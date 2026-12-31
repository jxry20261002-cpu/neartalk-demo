# NearTalk

国内邀请内测 0.9.80（115）的服务源码在 lab，构建入口为 lab/bundle.sh。详见[巡检清单](.github/inspection/README.md)和[项目记忆](https://github.com/jxry20261002-cpu/neartalk-demo/blob/main/PROJECT_MEMORY.md)。

## 历史资料 · 0.9.24

面向中国大陆及新加坡的成年人附近社交应用。当前仅为约定人员内测，非正式上线。使用 Android WebView + Java 原生桥接与 Node.js 24 / SQLite 后端。

**交接基线：0.9.24，versionCode 36。** 已完成 APK 签名、逻辑与接口测试及 OTA 文件；是否已经发布到用户实际服务器，以真实服务器及手机版本为准。0.9.25 UI 仅有已确认设计图，未实现。

- [交接文档](docs/HANDOFF.md)
- [后续开发计划](docs/ROADMAP.md)
- [附近页三方案（选择 B）](docs/design/01-nearby-options.png)
- [B 方案四个核心页面](docs/design/02-selected-B-four-pages.png)

## 开发入口

| 路径 | 用途 |
| --- | --- |
| app/assets/index.html | 页面结构与基础 CSS |
| app/assets/nine.css | 样式 |
| app/assets/nine.js | 登录、附近、聊天、资料、定位、版本更新 |
| app/assets/posts.js | 动态、评论、关注和个人主页 |
| app/*.java | Android 桥接、通知、更新、录音等 |
| server/api.cjs | API 版本 12 |
| server/review.cjs / matcher.cjs | 内容审核 |
| server/dashboard.* | 私有管理员后台 |
| ui-test.cjs / server/test.cjs | 模拟客户端与本地接口回归 |
| scripts/build-android.sh | Android 安全构建入口 |
| release-history/0.9.24 | 历史发布元数据、增量重建脚本参考（不能直接运行生产） |

开发环境 Node.js 24、JDK 17 或兼容 JDK、Android SDK 35 及 Build Tools 35，Playwright/Chromium 用于视觉测试。没有生产凭据也可直接跑客户端和后端逻辑测试。

Android 构建：仅在授权安全环境中提供原 GateConfig.java（模板 app/GateConfig.example.txt）及原 keystore；设置 ANDROID_HOME、NEARTALK_KEYSTORE 与 PREVIEW_PASS 环境变量后调用 scripts/build-android.sh。没有生产签名时只能进行明确标识的独立开发测试，不可向用户发布替代签名的升级包。
