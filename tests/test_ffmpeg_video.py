"""Read-only doctor behavior; no FFmpeg installation required."""

import importlib.util
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[1] / "optional/ffmpeg-video/scripts/doctor.py"
SPEC = importlib.util.spec_from_file_location("ffmpeg_video_doctor", SCRIPT)
doctor = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(doctor)


class DoctorTests(unittest.TestCase):
    def test_missing_cli_returns_json_and_installation_reminder(self):
        env = dict(os.environ, PATH="")
        env.pop("FFMPEG_BIN", None)
        env.pop("FFPROBE_BIN", None)
        result = subprocess.run([sys.executable, str(SCRIPT)], env=env,
                                capture_output=True, text=True, check=False)
        self.assertEqual(result.returncode, 1)
        payload = json.loads(result.stdout)
        self.assertFalse(payload["ready"])
        self.assertEqual(payload["scope"], "current_execution_environment")
        self.assertEqual(payload["binaries"]["ffmpeg"]["status"], "missing")
        self.assertTrue(any("请先安装" in msg for msg in payload["messages"]))

    def test_invalid_override_does_not_fall_back_to_path(self):
        with patch.dict(os.environ, {"FFMPEG_BIN": "/nonexistent/custom-ffmpeg"}), \
                patch.object(doctor.shutil, "which", return_value=None) as which:
            self.assertEqual(doctor.inspect_binary("ffmpeg")["status"], "invalid_config")
            self.assertTrue(all(call.args[0] == "/nonexistent/custom-ffmpeg" for call in which.call_args_list))

    def test_empty_override_is_a_configuration_error(self):
        with patch.dict(os.environ, {"FFMPEG_BIN": "", "FFPROBE_BIN": ""}):
            result = doctor.diagnose()
        self.assertFalse(result["ready"])
        self.assertEqual(result["binaries"]["ffmpeg"]["status"], "invalid_config")
        self.assertFalse(any("请先安装" in msg for msg in result["messages"]))

    @unittest.skipIf(os.name == "nt", "POSIX executable permission semantics")
    def test_nonexecutable_file_preserves_permission_error(self):
        with tempfile.TemporaryDirectory(prefix="ffmpeg test ") as directory:
            binary = Path(directory) / "ffmpeg"
            binary.write_text("#!/bin/sh\nexit 0\n")
            binary.chmod(0o600)
            # Explicit override and normal PATH discovery must agree.
            with patch.dict(os.environ, {"FFMPEG_BIN": str(binary)}):
                explicit = doctor.inspect_binary("ffmpeg")
            with patch.dict(os.environ, {"PATH": directory}, clear=True):
                discovered = doctor.inspect_binary("ffmpeg")
        for result in (explicit, discovered):
            self.assertEqual(result["status"], "unusable")
            self.assertIn("Permission", result["error"])
            self.assertEqual(result["path"], str(binary))

    def test_binary_execution_uses_argv_and_handles_timeout(self):
        binary = "/some directory/ffmpeg"
        with patch.object(doctor.subprocess, "run", side_effect=subprocess.TimeoutExpired(binary, 15)) as run:
            ok, error = doctor.run(binary, "-version")
            self.assertFalse(ok)
            self.assertIn("timed out", error)
            self.assertEqual(run.call_args.args[0], [binary, "-version"])
            self.assertEqual(run.call_args.kwargs["stdin"], subprocess.DEVNULL)
            self.assertNotIn("shell", run.call_args.kwargs)

    def test_found_but_unusable_is_not_reported_as_missing(self):
        with patch.object(doctor.shutil, "which", return_value="/tools/ffmpeg"), \
                patch.object(doctor, "run", return_value=(False, "wrong architecture")):
            result = doctor.inspect_binary("ffmpeg")
            self.assertEqual(result["status"], "unusable")
            self.assertIn("architecture", result["error"])

    def test_unexpected_executable_is_rejected(self):
        with patch.object(doctor.shutil, "which", return_value="/tools/wrong"), \
                patch.object(doctor, "run", return_value=(True, "Python 3.12")):
            self.assertEqual(doctor.inspect_binary("ffprobe")["status"], "unusable")

    def test_version_banner_on_either_stream_with_leading_warning(self):
        for name in ("ffmpeg", "ffprobe"):
            banner = name + " version 7.1\n"
            for stdout, stderr in ((banner, ""), ("", banner), ("wrapper notice\n", banner)):
                with self.subTest(name=name, stdout=stdout), \
                        patch.object(doctor.shutil, "which", return_value="/tools/" + name), \
                        patch.object(doctor.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, stdout, stderr)):
                    result = doctor.inspect_binary(name)
                    self.assertEqual(result["status"], "ok")
                    self.assertEqual(result["version"], banner.strip())

    def test_version_banner_does_not_override_failed_exit(self):
        with patch.object(doctor.shutil, "which", return_value="/tools/ffmpeg"), \
                patch.object(doctor.subprocess, "run", return_value=subprocess.CompletedProcess([], 1, "ffmpeg version 7.1\n", "failure")):
            self.assertEqual(doctor.inspect_binary("ffmpeg")["status"], "unusable")

    def test_two_and_three_column_filter_tables(self):
        for flags in ("..", "TS", "...", "T.C", ".SC"):
            with self.subTest(flags=flags), \
                    patch.object(doctor, "inspect_binary", return_value={"status": "ok", "path": "/tools/ffmpeg"}), \
                    patch.object(doctor, "run", return_value=(True, "Filters:\n " + flags + " subtitles V->V Render subtitles\n")):
                self.assertTrue(doctor.diagnose(["subtitles"])["ready"])

    def test_missing_ffprobe_blocks_base_readiness(self):
        def inspect(name):
            return {"status": "ok" if name == "ffmpeg" else "missing", "path": name}
        with patch.object(doctor, "inspect_binary", side_effect=inspect):
            result = doctor.diagnose()
        self.assertFalse(result["base_available"])
        self.assertFalse(result["ready"])

    def test_optional_capabilities_only_block_when_requested(self):
        filters = "Filters:\n T.. = Timeline support\n ... scale V->V Scale\n ... loudnorm A->A Normalize\n"
        encoders = "Encoders:\n V..... libx264 H.264\n A..... aac AAC\n"
        def run(binary, *args):
            return True, filters if args[-1] == "-filters" else encoders
        with patch.object(doctor, "inspect_binary", return_value={"status": "ok", "path": "/tools/ffmpeg"}), \
                patch.object(doctor, "run", side_effect=run):
            self.assertTrue(doctor.diagnose()["ready"])
            self.assertTrue(doctor.diagnose(["scale"], ["libx264", "aac"])["ready"])
            result = doctor.diagnose(["subtitles"])
        self.assertTrue(result["base_available"])
        self.assertFalse(result["ready"])
        self.assertEqual(result["checks"][0]["status"], "missing")

    def test_failed_capability_command_is_not_a_missing_filter(self):
        with patch.object(doctor, "inspect_binary", return_value={"status": "ok", "path": "/tools/ffmpeg"}), \
                patch.object(doctor, "run", return_value=(False, "execution failed")):
            result = doctor.diagnose(["subtitles"])
        self.assertFalse(result["ready"])
        self.assertEqual(result["checks"][0]["status"], "error")

    def test_malformed_successful_response_is_not_a_capability_result(self):
        for output in ("done", "Filters:\n ERROR subtitles something broke", "Encoders:\n V..... = Video"):
            with self.subTest(output=output), \
                    patch.object(doctor, "inspect_binary", return_value={"status": "ok", "path": "/tools/ffmpeg"}), \
                    patch.object(doctor, "run", return_value=(True, output)):
                result = doctor.diagnose(["subtitles"])
                self.assertFalse(result["ready"])
                self.assertEqual(result["checks"][0]["status"], "error")

    def test_component_table_does_not_accept_diagnostic_lines(self):
        output = "Filters:\n ... scale V->V Scale\n ERROR subtitles failed to load\n"
        self.assertEqual(doctor.component_names(output, "filter"), {"scale"})

    def test_invalid_cli_arguments_exit_two(self):
        result = subprocess.run([sys.executable, str(SCRIPT), "--require-filter"],
                                capture_output=True, text=True, check=False)
        self.assertEqual(result.returncode, 2)


class RecipeIntegrationTests(unittest.TestCase):
    """Execute the documented recipes against synthetic media when tools exist."""

    @classmethod
    def setUpClass(cls):
        result = doctor.diagnose(["subtitles", "loudnorm"], ["libx264", "aac", "libmp3lame"])
        if not result["ready"]:
            if os.environ.get("FFMPEG_VIDEO_REQUIRE_INTEGRATION") == "1":
                raise RuntimeError("Required integration dependencies unavailable: " + json.dumps(result))
            raise unittest.SkipTest("Integration requires FFmpeg/ffprobe, libass, libx264, AAC and libmp3lame")
        cls.binaries = {name: item["path"] for name, item in result["binaries"].items()}

    def execute(self, args, cwd):
        args = [self.binaries.get(args[0], args[0]), *args[1:]]
        result = subprocess.run(args, cwd=cwd, stdin=subprocess.DEVNULL,
                                capture_output=True, timeout=60, check=False)
        self.assertEqual(result.returncode, 0, result.stderr.decode("utf-8", "replace")[-4000:])
        return result

    def probe(self, name, cwd):
        return json.loads(self.execute(["ffprobe", "-v", "error", "-show_format",
                                       "-show_streams", "-of", "json", name], cwd).stdout)

    def test_silent_input_and_short_narration(self):
        document = (SCRIPT.parents[1] / "references/ffmpeg-recipes.md").read_text(encoding="utf-8")
        commands = {args[-1]: args for args in
                    (shlex.split(line) for line in document.splitlines() if line.startswith("ffmpeg "))}
        with tempfile.TemporaryDirectory(prefix="ffmpeg silent audit ") as directory:
            work = Path(directory)
            self.execute(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=320x180:r=30:d=8",
                          "-an", "-c:v", "libx264", "input.mp4"], work)
            self.execute(commands["clip-01.mp4"], work)
            clip = self.probe("clip-01.mp4", work)
            self.assertEqual([s["codec_type"] for s in clip["streams"]], ["video"])
            shutil.copyfile(work / "clip-01.mp4", work / "captioned.mp4")
            self.execute(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                          "sine=frequency=440:sample_rate=48000:duration=2",
                          "-c:a", "pcm_f32le", "mix.wav"], work)
            final_command = list(commands["final.mp4"])
            final_command[final_command.index("-af") + 1] = final_command[final_command.index("-af") + 1].replace("whole_dur=10", "whole_dur=5")
            final_command[final_command.index("-t") + 1] = "5"
            self.execute(final_command, work)
            final = self.probe("final.mp4", work)
            for stream in final["streams"]:
                self.assertAlmostEqual(float(stream["duration"]), 5, delta=0.1)
            tail = self.execute(["ffmpeg", "-v", "error", "-ss", "4", "-i", "final.mp4",
                                 "-map", "0:a:0", "-f", "f32le", "-c:a", "pcm_f32le", "-"], work).stdout
            self.assertGreater(len(tail), 0)
            self.assertLess(max(abs(s[0]) for s in struct.iter_unpack("<f", tail)), 1e-5)

    def test_documented_video_pipeline(self):
        document = (SCRIPT.parents[1] / "references/ffmpeg-recipes.md").read_text(encoding="utf-8")
        recipes = [shlex.split(line) for line in document.splitlines() if line.startswith("ffmpeg ")]
        commands = {args[-1]: args for args in recipes}
        with tempfile.TemporaryDirectory(prefix="ffmpeg video audit ") as directory:
            work = Path(directory)
            self.execute(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=30:d=8",
                          "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=8",
                          "-c:v", "libx264", "-c:a", "aac", "-shortest", "input.mp4"], work)
            self.execute(commands["clip-01.mp4"], work)
            clip = self.probe("clip-01.mp4", work)
            self.assertAlmostEqual(float(clip["format"]["duration"]), 5, delta=0.1)
            shutil.copyfile(work / "clip-01.mp4", work / "clip-02.mp4")
            (work / "clips.ffconcat").write_text("ffconcat version 1.0\nfile 'clip-01.mp4'\nfile 'clip-02.mp4'\n")
            self.execute(commands["joined.mp4"], work)
            # Control uses the same encoder and subtitle filter, but its cue is
            # outside the sampled frame; re-encoding alone cannot pass the test.
            (work / "captions.srt").write_text("1\n00:00:06,000 --> 00:00:09,000\nAUDIT TEST\n", encoding="utf-8")
            (work / "fonts").mkdir()
            self.execute([*commands["captioned.mp4"][:-1], "subtitle-control.mp4"], work)
            (work / "captions.srt").write_text("1\n00:00:00,000 --> 00:00:03,000\nAUDIT TEST\n", encoding="utf-8")
            self.execute(commands["captioned.mp4"], work)
            self.execute(commands["soft-subtitles.mp4"], work)
            soft = self.probe("soft-subtitles.mp4", work)
            self.assertIn("mov_text", [stream["codec_name"] for stream in soft["streams"]])
            # A visible subtitle must change decoded pixels, not just metadata.
            frames = []
            for filename in ("subtitle-control.mp4", "captioned.mp4"):
                frames.append(self.execute(["ffmpeg", "-v", "error", "-ss", "1", "-i", filename,
                                            "-frames:v", "1", "-an", "-f", "md5", "-"], work).stdout)
            self.assertNotEqual(*frames)
            for filename, duration in (("voice.wav", 10), ("music.mp3", 3)):
                codec = "pcm_f32le" if filename.endswith("wav") else "libmp3lame"
                self.execute(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                              "aevalsrc=0.95*sin(2*PI*440*t)|0.95*sin(2*PI*440*t):s=48000:d=" + str(duration),
                              "-c:a", codec, filename], work)
            self.execute(commands["mix.wav"], work)
            raw = self.execute(["ffmpeg", "-v", "error", "-i", "mix.wav", "-t", "1",
                                "-f", "f32le", "-c:a", "pcm_f32le", "-"], work).stdout
            peak = max(abs(sample[0]) for sample in struct.iter_unpack("<f", raw))
            self.assertGreater(peak, 1, "Fixture must expose the mix's clipping risk")
            self.execute(commands["final.mp4"], work)
            final = self.probe("final.mp4", work)
            video = next(s for s in final["streams"] if s["codec_type"] == "video")
            audio = next(s for s in final["streams"] if s["codec_type"] == "audio")
            self.assertEqual((video["width"], video["height"], video["codec_name"], video["pix_fmt"]),
                             (1080, 1920, "h264", "yuv420p"))
            self.assertEqual(video["avg_frame_rate"], "30/1")
            self.assertEqual((audio["codec_name"], audio["sample_rate"]), ("aac", "48000"))
            self.assertAlmostEqual(float(final["format"]["duration"]), 10, delta=0.15)
            measured = self.execute(["ffmpeg", "-hide_banner", "-i", "final.mp4", "-af",
                                     "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], work)
            loudness = json.loads(re.search(rb'\{\s*"input_i".*?\}', measured.stderr, re.S).group())
            self.assertLess(float(loudness["input_tp"]), 0)
            self.assertAlmostEqual(float(loudness["input_i"]), -16, delta=1)
            decode = next(args for args in recipes if "-xerror" in args)
            self.execute(decode, work)
            self.execute(commands["preview-01.png"], work)
            shutil.copyfile(work / "preview-01.png", work / "photo.png")
            self.execute(commands["photo-clip.mp4"], work)
            photo = self.probe("photo-clip.mp4", work)
            self.assertAlmostEqual(float(photo["format"]["duration"]), 4, delta=0.1)
            self.assertEqual([s["codec_type"] for s in photo["streams"]], ["video"])


if __name__ == "__main__":
    unittest.main()
