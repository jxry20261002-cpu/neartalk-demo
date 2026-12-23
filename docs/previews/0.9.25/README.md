# NearTalk 0.9.25 预览与验收记录

截图使用 393 × 790 的 Chromium 移动视口，账号、会话、动态和定位均为测试脚本提供的模拟数据。附近页先显示筛选和成员，地图在下一帧之后初始化。截图演示地图瓦片请求失败时的重试入口、片区头像和在线状态。

| 页面 | 预览 |
| --- | --- |
| 附近 | [地图失败、重试和片区头像](nearby.png) |
| 发现 | [全部动态、关注和发布入口](discover.png) |
| 消息 | [搜索、置顶、未读和联系人](messages.png) |
| 我的 | [资料、剩余时长、会员与分组设置](profile.png) |
| 聊天 | [全屏会话、消息气泡和输入栏](chat.png) |

## 自动化验证

| 命令 | 结果 |
| --- | --- |
| `node ui-test.cjs` | 通过，覆盖账号、资料、社交动态、聊天及通知模拟 |
| `node server/test.cjs` | 通过，覆盖本地 HTTPS API、SQLite 数据迁移、置顶、删除和权限 |
| `node server/matcher-test.cjs` | 通过，覆盖审核规则与 5 万条规则数据 |
| `node server/dashboard-test.cjs` | 通过，覆盖本地管理员操作及权限 |
| `node layout-test.cjs`、`node nickname-test.cjs` | 通过，在云端以回环 HTTP 运行原有断言，适配 Chromium 的本地文件访问策略 |
| `node scripts/check-ui-0925.cjs` | 通过，覆盖瓦片未返回时的附近列表与筛选、地图失败后重试成功、停止定位展示、搜索、置顶、昵称与通知入口，检查 320、360、393 和 430 宽度及 393 × 400 短视口 |
| Android API 35 构建 | Java 编译、DEX、资源打包和 APK 对齐通过；包名 `app.neartalk.preview`，versionName 0.9.25，versionCode 37 |

安装 Playwright 后，可用 `node scripts/check-ui-0925.cjs /tmp/neartalk-previews` 重新生成截图。默认使用 `/usr/bin/chromium`，可用 `NEARTALK_CHROMIUM` 指定 Chromium 路径。云端工作区可将 `NODE_PATH` 设为 `/workspace/.neartalk-tools/browser/node_modules`，并使用 `/workspace/.neartalk-tools/check-browser.sh` 运行既有浏览器用例。

## 真机待验

- Samsung 和 Huawei 上的系统键盘、手势导航和短屏下输入栏，包含表情、图片预览和语音模式。
- 会话与消息长按、语音录制及上滑取消、图片选择、后台及锁屏通知。
- 定位授权、停止分享、弱网地图瓦片与网络恢复。
- 原签名升级和 OTA。当前构建使用临时配置模板，产物为无签名编译候选。
