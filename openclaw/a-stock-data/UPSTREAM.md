# 来源与许可

本技能基于 Simon 林（simonlin1212）的 a-stock-data 3.10.5，保留 [Apache-2.0 许可](LICENSE)。原始文件与测试可从[固定提交](https://github.com/simonlin1212/a-stock-data/tree/0121f1ed0fa44025c13f96cb8b03062b31fc3938)取得。

本地集成版本 `3.10.8` 将内嵌实现移至 `scripts/a_stock_data/`，为各模块补全导入，将调用说明按主题拆至 `references/`。行情与财务查询分开加载 TCP 客户端，问财密钥和可选服务地址按宿主配置读取，北向缓存可指定任务路径，备用 HTTP 请求使用系统证书校验。回归测试从模块导入实际实现。
