# NearTalk — Codex 项目约定

## 当前界面开发入口

创建或修改前端页面、样式、组件、交互状态及运营面板前，必须先读取根目录 [DESIGN.md](DESIGN.md) 与 [.agents/skills/neartalk-design/SKILL.md](.agents/skills/neartalk-design/SKILL.md)，执行 neartalk-design 流程。完成后实际渲染、看截图、修正并复测。禁止只改静态稿或绕过视觉验证。

有 development/ 时以该目录为当前内测客户端，否则使用根目录的 app/assets 和 preview 组装链。下面 0.9.24 的版本、视觉和入口说明仅用于历史参考。现行界面采用正体字标、松绿色操作和距离雷达。发布权限、隐私及数据保护约束始终有效。

## 目标
从已打包并通过逻辑测试的 **0.9.24（versionCode 36）** 继续开发。下一版本 **0.9.25** 是用户确认的 B「极简白」UI 改版，并非重写应用。先阅读 README.md、docs/HANDOFF.md、docs/ROADMAP.md 及 docs/design/02-selected-B-four-pages.png。
 
## 必须遵守
- 尽量使用现有 Android WebView + Java 原生桥接、HTML/CSS/JavaScript、Node.js 24 + SQLite 架构；不要擅自迁移框架、替换数据库或改变 API 协议（version 12）。
- 保持 Android package ID app.neartalk.preview，版本号单调增长，正式升级使用原签名。不能创建替代生产签名，不得把密钥、GateConfig.java、部署访问码、证书私钥、后台账号密码、真实用户数据库放入 git、工单、日志或聊天。
- 未经用户明确批准，不推送到生产、不连接或修改真实服务器、不重启真实服务、不清除账号或数据。先本地测试，生成候选更新包与变更记录。部署使用增量、校验、备份与回滚。
- 保留现有真实用户身份、聊天内容、昵称、消息长按删除、会话置顶/删除、后台通知、内容审核、会员时长、定位隐私、拉黑举报；用户明确取消会话免打扰，不要加入。
- 地图头像对应大致区域，不暴露真实精确位置。定位权限与主动开启展示、关闭入口必须保留；默认展示年龄，可隐藏。地图道路是真实地图服务数据，不得把设计图中的示意地图或虚构头像作为生产内容。
- 仅限受邀成年人；内容审核、隐私与安全为基础功能，不得收费。地图商用接入、正式注册方式、支付、移动推送等需另行确认。
- UI 以参考图为方向：白色背景、精细留白、紫品牌点缀、清晰线性图标，原生键盘出现时布局不能遮挡输入框。不要仿制其他 App 专有视觉。
- 每个版本先跑测试并记录失败/未验证项，需实机测试的事项明确列出。不要把 mock 测试或 APK 签名验证说成真机验收。

## 快速测试
Node.js 24（含 node:sqlite）、openssl。
从根目录运行：
  node ui-test.cjs
  node server/test.cjs
  node server/matcher-test.cjs
  node server/dashboard-test.cjs
视觉测试需要 Playwright + Chromium；若缺少浏览器，先安装合法开发依赖或说明未验证，不得伪造通过。
  node layout-test.cjs
  node nickname-test.cjs
发布新版本前再检查 versionName、versionCode、签名指纹及 release manifest 数据。
