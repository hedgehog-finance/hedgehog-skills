import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const EXPECTED = {
  "a-stock-data": "3.10.8",
  "global-stock-data": "2.3.1",
  "tushare-data": "1.1.17",
  "ffmpeg-video": "1.0.2",
  "company-valuation": "3.0.5",
  deliver_files: "2.1.3",
  "doc-convert": "2.1.3",
  "fin-calc": "1.0.4",
  "gen-chart": "2.4.2",
  "gen-ppt": "2.4.4",
  "hedgehog-company-index-data": "1.12.0",
  "hedgehog-macro-industry-data": "1.8.3",
  "hedgehog-news-reports": "1.9.3",
  "hog-gateway-tools": "4.1.2",
  math_calc: "1.1.2",
  "table-convert": "1.1.2",
  "tech-indicators": "1.1.2",
  web_fetch: "1.1.3",
  "gen-rich-ppt": "1.1.3",
  "hog-finnhub": "1.1.2",
  "hog-openbb": "1.1.3",
  "ThsFinancial": "1.0.1",
};

test("imported optional data skills retain their complete pinned upstream files", () => {
  for (const name of ["tushare-data", "global-stock-data"]) {
    const directory = join(REPO_ROOT, "optional", name);
    const metadata = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
    const files = JSON.parse(readFileSync(join(directory, "upstream-files.json"), "utf8"));
    assert.match(metadata.upstream.commit, /^[a-f0-9]{40}$/);
    assert.ok(Object.keys(files).length > 1, `${name}: missing upstream snapshot`);
    assert.equal(files["SKILL.md"], metadata.upstream.skillSha256);
    for (const [file, digest] of Object.entries(files)) {
      const original = readFileSync(join(directory, "references", "upstream", file));
      assert.equal(createHash("sha256").update(original).digest("hex"), digest, `${name}: ${file}`);
    }
    const upstream = readFileSync(join(directory, "references", "upstream", "SKILL.md"), "utf8");
    assert.equal(upstream.match(/^version: (.+)$/m)?.[1], metadata.upstream.version);
    for (const readme of ["README.md", "optional/README.md"]) {
      assert.ok(readFileSync(join(REPO_ROOT, readme), "utf8").includes("| `" + name + "` | " + metadata.version + " |"), readme);
    }
  }
});

function validateSkillDirectory(directory) {
  const packagePath = join(directory, "package.json");
  if (!existsSync(packagePath)) return false;
  const packageJson = JSON.parse(readFileSync(packagePath, "utf8"));
  const expected = EXPECTED[packageJson.name];
  if (!expected) return false;
  assert.equal(packageJson.version, expected, packagePath);

  const skillPath = join(directory, "SKILL.md");
  const skillText = readFileSync(skillPath, "utf8");
  const frontmatter = skillText.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
  assert.ok(frontmatter, `${skillPath}: missing frontmatter`);
  const rootVersion = frontmatter.match(/^version: (.+)$/m)?.[1];
  // HogAgent and Gateway installation guards only read the root version field.
  assert.equal(rootVersion?.trim(), expected, `${skillPath}: root version`);

  if (packageJson.name === "gen-ppt") {
    assert.ok(skillText.includes("GenPPT `v" + expected + "`"), `${skillPath}: artifact version`);
  }

  const lockPath = join(directory, "package-lock.json");
  if (existsSync(lockPath)) {
    const lock = JSON.parse(readFileSync(lockPath, "utf8"));
    assert.equal(lock.version, expected, lockPath);
    assert.equal(lock.packages[""].version, expected, lockPath);
  }
  return true;
}

test("all changed same-name Skill copies share the selected patch version", () => {
  const roots = ["hogagent", "openclaw", "hermes", "optional"].map((name) => join(REPO_ROOT, name));
  const mainSkills = resolve(REPO_ROOT, "../hedgehog/hogagent/skills");
  if (existsSync(mainSkills)) roots.push(mainSkills);

  const seen = new Map();
  for (const root of roots) {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const directory = join(root, entry.name);
      const packagePath = join(directory, "package.json");
      if (!existsSync(packagePath)) continue;
      const packageJson = JSON.parse(readFileSync(packagePath, "utf8"));
      if (!validateSkillDirectory(directory)) continue;
      seen.set(packageJson.name, (seen.get(packageJson.name) || 0) + 1);
    }
  }
  for (const name of Object.keys(EXPECTED)) assert.ok(seen.has(name), `missing changed Skill: ${name}`);
});

test("platform manifests, README tables and embedded CLI versions agree", () => {
  const overview = readFileSync(join(REPO_ROOT, "README.md"), "utf8");
  for (const platform of ["hogagent", "openclaw", "hermes", "optional"]) {
    const manifestPath = join(REPO_ROOT, platform, "version.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const readme = readFileSync(join(REPO_ROOT, platform, "README.md"), "utf8");
    for (const [name, version] of Object.entries(manifest)) {
      if (EXPECTED[name]) assert.equal(version, EXPECTED[name], `${manifestPath}: ${name}`);
      const row = "| `" + name + "` | " + version + " |";
      assert.ok(overview.includes(row), `README.md: missing ${name} ${version}`);
      assert.ok(readme.includes(row), `${platform}/README.md: missing ${name} ${version}`);
    }
  }

  for (const platform of ["hogagent", "openclaw", "hermes"]) {
    const gateway = readFileSync(join(REPO_ROOT, platform, "hog-gateway-tools", "cli.mjs"), "utf8");
    assert.equal(gateway.match(/const VERSION = "([^"]+)"/)?.[1], EXPECTED["hog-gateway-tools"]);
  }
  for (const platform of ["openclaw", "hermes"]) {
    const deliver = readFileSync(join(REPO_ROOT, platform, "deliver_files", "cli.mjs"), "utf8");
    assert.match(deliver, /const VERSION = "2\.1\.3"/);
  }
});


function sharedSkillFiles(directory, relative = "") {
  return readdirSync(join(directory, relative), { withFileTypes: true })
    .filter(entry => !["node_modules", "package-lock.json", "SKILL.md", ".DS_Store", "__pycache__"].includes(entry.name))
    .flatMap(entry => {
      const file = join(relative, entry.name);
      return entry.isDirectory() ? sharedSkillFiles(directory, file) : [file];
    })
    .sort();
}

test("a-stock-data ships standalone modules and references in all three platform bundles", () => {
  const name = "a-stock-data";
  const canonical = join(REPO_ROOT, "openclaw", name);
  const files = sharedSkillFiles(canonical);
  for (const platform of ["hogagent", "openclaw", "hermes"]) {
    const directory = join(REPO_ROOT, platform, name);
    assert.equal(validateSkillDirectory(directory), true);
    const manifest = JSON.parse(readFileSync(join(REPO_ROOT, platform, "version.json"), "utf8"));
    assert.equal(manifest[name], EXPECTED[name]);
    assert.deepEqual(sharedSkillFiles(directory), files);
    for (const file of files) {
      // HogAgent reads its per-skill JSON. The other hosts inject the two environment variables.
      if (platform === "hogagent" && file === join("scripts", "a_stock_data", "platform_config.py")) continue;
      assert.deepEqual(readFileSync(join(directory, file)), readFileSync(join(canonical, file)), file);
    }
    const entry = readFileSync(join(directory, "SKILL.md"), "utf8");
    for (const file of files.filter(path => path.endsWith(".md") && path.startsWith("references"))) {
      assert.ok(entry.includes(file.replaceAll("\\", "/")), `${platform}: unreachable ${file}`);
    }
    assert.ok(readFileSync(join(REPO_ROOT, platform, "README.md"), "utf8").includes("| `a-stock-data` | " + EXPECTED[name] + " |"));
  }
});

test("gen-ppt shared files and published version tables stay synchronized", () => {
  const canonical = join(REPO_ROOT, "openclaw", "gen-ppt");
  const copies = [join(REPO_ROOT, "hermes", "gen-ppt")];
  const bundled = resolve(REPO_ROOT, "../hedgehog/hogagent/skills/gen-ppt");
  if (existsSync(bundled)) copies.push(bundled);
  const files = sharedSkillFiles(canonical);
  for (const copy of copies) {
    assert.deepEqual(sharedSkillFiles(copy), files, `${copy}: shared file list`);
    for (const file of files) {
      assert.deepEqual(readFileSync(join(copy, file)), readFileSync(join(canonical, file)), `${copy}: ${file}`);
    }
  }
  for (const readme of ["README.md", "openclaw/README.md", "hermes/README.md"]) {
    assert.ok(readFileSync(join(REPO_ROOT, readme), "utf8").includes("| `gen-ppt` | " + EXPECTED["gen-ppt"] + " |"), readme);
  }
});


test("Gateway tools runtimes, references and versions match all three Skills distributions", () => {
  const canonical = join(REPO_ROOT, "hogagent", "hog-gateway-tools");
  const copies = [join(REPO_ROOT, "openclaw", "hog-gateway-tools"), join(REPO_ROOT, "hermes", "hog-gateway-tools")];
  const files = sharedSkillFiles(canonical);
  for (const copy of copies) {
    assert.equal(validateSkillDirectory(copy), true);
    assert.deepEqual(sharedSkillFiles(copy), files, `${copy}: runtime/reference file list`);
    for (const file of files) assert.deepEqual(readFileSync(join(copy, file)), readFileSync(join(canonical, file)), `${copy}: ${file}`);
  }
  const expected = readFileSync(join(canonical, "SKILL.md"), "utf8");
  for (const reference of ["session-canvas.md", "factor-material.md"]) {
    assert.ok(files.includes(join("references", reference)));
    assert.ok(expected.includes(`](references/${reference})`), `Missing Skill link to ${reference}`);
  }
  const canvas = readFileSync(join(canonical, "references", "session-canvas.md"), "utf8");
  assert.ok(canvas.includes('<html data-canvas="custom">'), "Missing custom canvas root marker");
  assert.equal(readFileSync(join(copies[0], "SKILL.md"), "utf8"), expected);
  const hermes = readFileSync(join(copies[1], "SKILL.md"), "utf8");
  assert.match(hermes, /prerequisites:\n  commands: \[node\]/);
  assert.equal(hermes.replace("compatibility: Requires Node.js >=18 in the Hermes terminal runtime.\nprerequisites:\n  commands: [node]\n", "").replaceAll("${HERMES_SKILL_DIR}", "<skill_path>"), expected);
  for (const readme of ["README.md", "hogagent/README.md", "openclaw/README.md", "hermes/README.md"]) {
    assert.ok(readFileSync(join(REPO_ROOT, readme), "utf8").includes("| `hog-gateway-tools` | " + EXPECTED["hog-gateway-tools"] + " |"), readme);
  }
});
