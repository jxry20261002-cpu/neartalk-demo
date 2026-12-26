# NearTalk

面向成年人的附近社交应用，当前处于 Android 邀请内测阶段。

**接手项目先看 [项目记忆](PROJECT_MEMORY.md) 和 [最新开发进度](https://github.com/jxry20261002-cpu/neartalk-demo/tree/project-memory)。** 开发前读 [AGENTS.md](AGENTS.md)，以 [development](development/README.md) 为内测客户端入口，以 [版本验收清单](development/LAUNCH_CHECKLIST.md) 区分自动验证和待测真机项目。

## 历史资料 · 0.9.24

以下为早期交接快照。0.9.25 计划和旧构建命令仅供追溯。

- [交接文档](docs/HANDOFF.md)
- [后续开发计划](docs/ROADMAP.md)
- [附近页三方案（选择 B）](docs/design/01-nearby-options.png)
- [B 方案四个核心页面](docs/design/02-selected-B-four-pages.png)

### 旧版开发入口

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
