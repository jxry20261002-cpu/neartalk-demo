# 106 候选验证说明

本目录保留原路径。stage 为 106，api 和 legacy 是历史夹具。配套服务分支 candidate/service-106 需独立检出，在其根目录用 bash lab/bundle.sh 和 bash lab/test.sh 进行隔离构建与测试。用 NT_SERVICE 指向这份检出，在客户端 development 运行 npm test。JDK 环境额外运行 python3 candidate105/checks/session106.py。手机和 105 接口兼容，新增审核验收要求配套服务，按 check.sh 的移动测试步骤准备临时 Z 目录后，以 NT106_REVIEW=1 NT_REVIEW_IMAGES=1 运行该目录的 lab/test.sh 并传入解包的 apk/assets。只允许使用合成数据及回环测试包。旧版 verify.sh 仅用于历史兼容验证。

# 0.9.73 兼容候选

本目录用于隔离验收。未连接生产数据库，未附带可分发的安装包。stage 为 Android 候选源文件，api 为服务端，legacy 为 102 迁移基线，checks 和 lab 为验证程序。使用 102 加密更新文件作下载夹具。当前分支不会切换手机更新，常规开发工作流在发现 compat102 时同时验证 105 客户端和 ntlab03 实际更新清单。

## 复验

需要 Linux 非 root 用户、Node.js 24、npm、OpenSSL、curl、FFmpeg、Chromium 和本地可用的 ntlab03 提交 7791729b。仅在隔离工作副本执行。运行 bash verify.sh。若要复验升级界面，传入 NT_102_ASSETS（0.9.70 客户端 assets 绝对路径）。若要复验启动与回退，传入 NT_102_SERVICE（该版本由 lab/bundle.sh 生成的 release.cjs 绝对路径）。如需编译隔离客户端，配置 ANDROID_HOME 和 NV_JAR（nv-websocket-client 2.14）。该脚本只会构建回环测试包。不要向它提供生产签名材料或真实数据库。

## 上线前

1. 在原 ECS 核实存储空间、服务环境及备份。保留停写时的一致副本、旧服务、加密更新包以及独立恢复材料。实际恢复验证后才能继续。
2. 核验 tools 的锁定依赖、原生驱动、城市数据、独立数据库密钥与举报密钥的备份。对真实库副本演练迁移。首次导入成功后撤销首次迁移许可。
3. 使用受控构建配置和原签名站，复核双指纹、包名、105 版本码、历史签名一致性、V2/V3 和加密更新往返。准备新清单及配套部署、巡检和回退验证。
4. 停写窗口验证旧端升级通道、加密数据库及健康检查后再开放新包。有新写入后禁止直接覆盖为旧库。若需回退，先封存新库并核对写入差异。
5. 两台手机都覆盖安装并登录，核对安全码，再测试新私聊、历史媒体、群聊、锁屏通知和断线恢复。勿卸载或清除应用数据。换机恢复与前向保密尚未提供。
