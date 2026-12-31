# NearTalk 开发验证

改界面之前阅读 [设计规范](../DESIGN.md) 和 [项目 Skill](../.agents/skills/neartalk-design/SKILL.md)。依赖就绪后运行 `npm run design:check`，或用 `npm run design:fix` 先做等值替换。完整测试会再次从 APK 解包渲染，截图和报告保存在本机 `development/build/visual/`。

当前国内版见 [0.9.81（117）](candidate117/README.md)。下述旧版群聊检查仅在历史兼容环境中运行。

## 历史验证入口

这里是 0.9.67（版本码 99）的内测客户端构建源码和自动化测试。仓库根目录的旧客户端保留作参考。后续修改内测客户端时，请更新本目录并在拉取请求中检查验证报告。工作流只能看到已推送的改动，不能自动读取其他工作区或私有分支。

[打开开发验证](https://github.com/jxry20261002-cpu/neartalk-demo/actions/workflows/neartalk-dev.yml) 可手动选择 main 运行。北京时间每天 03 时 23 分执行一次。向 main、dev/**、codex/** 提交开发变更或向 main 提交拉取请求也会触发检查。服务使用 ntlab03 的同一份代码和临时数据库。服务端分支的验证工作流从 main 取客户端。两份工作流需同步维护。

1. ESLint 检查客户端、构建脚本和服务端代码。npm audit 发现高危及以上问题时检查失败。
2. 在隔离环境中构建服务，检查消息、账号、权限、图片、额度及服务监测。
3. 使用 Android 35 编译未签名 APK，地址指向回环网络，分发密钥临时生成。验证对齐、解包资源和 Java 单块、多块断点续传。
4. 用 Playwright 检查 APK 内真实页面与模拟 Android 桥接，包括启动、雷达、群聊、私聊、动态和管理页。重连时分别检查同步、重复消息和补发事件。系统通知、角标、定位和覆盖安装仍需真机验证。
5. 主分支运行失败或重连提醒需要复核时，单独任务只在公开 Issues 中记录类别和运行链接。同名机器人问题未关闭时不重复创建。复核后由维护者关闭。拉取请求没有写入权限。

周一由 Dependabot 检查依赖更新。不要自动合并。特别注意，向 ntlab03 合并 lab 目录的依赖变更会触发现有测试服发布，合并前须确认。开发验证本身不会上传安装包、读取部署环境、连接测试服或发布版本。开发工作流未接入外部 AI。

## 本地复现

使用 Linux、Node.js 24、Java 21、Android SDK 35（Build Tools 35.0.0）、Chrome 或 Chromium。设置 ANDROID_HOME，指定 NT_SERVICE 为已检出的 ntlab03 绝对路径。两个仓库的修改均应经过检查。使用全新的测试目录，不使用真实用户数据。

```bash
(cd "$NT_SERVICE" && bash lab/bundle.sh && bash lab/test.sh)
cd development
npm ci --ignore-scripts --no-audit --no-fund
node quality.cjs
npm test
npm audit --audit-level=high
(cd "$NT_SERVICE/lab" && npm audit --audit-level=high)
```

GitHub 定时任务可能排队延迟。公开仓库长期无活动时需检查定时任务是否仍启用。

### 候选版补充验证

使用上面生成的回环 APK 解包资源。在独立的测试环境中依次运行，每个进程需要独占本机 18443 端口。设置 ASSETS 为本版解包后的 assets 目录，PREVIOUS 为版本码 88 的 assets 目录，VOICE 为合成的 30 秒 AAC/M4A 语音样本。

```bash
export NODE_PATH="$NT_SERVICE/lab/node_modules" NT_SQLITE_44=1
NT_EXTRA_RECOVERY=1 node preview/full/check.cjs "$ASSETS" "$NT_SERVICE/lab/release.cjs"
for n in 20 50 100 200; do
  NT_LOCAL_ONLINE="$n" node preview/full/check.cjs "$ASSETS" "$NT_SERVICE/lab/release.cjs"
done
NT_PREVIOUS_ASSETS="$PREVIOUS" NT_VOICE_FIXTURE="$VOICE" node preview/full/check.cjs "$ASSETS" "$NT_SERVICE/lab/release.cjs"
```

在线测试使用临时 SQLite 和 WSS 连接，先按每秒约 40 次做一轮同步，再做一轮心跳。断开其中一个会话、发送一条文字并重连。它只覆盖短时本机负载。详见验收清单。
