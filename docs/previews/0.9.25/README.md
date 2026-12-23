# NearTalk 0.9.25 预览与验收记录

截图使用 393 × 790 的 Chromium 移动视口，账号、会话、动态和定位均为测试脚本提供的模拟数据。附近页先显示地图。首次打开只显示通用地图，用户确认开启展示后，才使用约 1 公里网格定位附近成员。瓦片加载失败时，仍可筛选附近列表并继续聊天。附近页截图演示了失败重试、片区头像和在线状态。

| 页面 | 预览 |
| --- | --- |
| 附近 | [地图优先、重试和片区头像](nearby.png) |
| 发现 | [全部动态、关注和发布入口](discover.png) |
| 消息 | [搜索、置顶、会话菜单、未读和联系人](messages.png) |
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
| `node scripts/check-ui-0925.cjs` | 通过，覆盖地图优先、主动开启和关闭位置展示、点击头像打开资料、地图失败与恢复、动态加载失败和保留旧内容、会话及消息菜单、搜索和设置，检查 320、360、393 和 430 宽度及 393 × 400 短视口 |
| Android API 35 构建 | Java 编译、DEX、资源打包和 APK 对齐通过；包名 `app.neartalk.preview`，versionName 0.9.25，versionCode 37 |

安装 Playwright 后，可用 `node scripts/check-ui-0925.cjs /tmp/neartalk-previews` 重新生成截图。默认使用 `/usr/bin/chromium`，可用 `NEARTALK_CHROMIUM` 指定 Chromium 路径。云端工作区可将 `NODE_PATH` 设为 `/workspace/.neartalk-tools/browser/node_modules`，并使用 `/workspace/.neartalk-tools/check-browser.sh` 运行既有浏览器用例。

现有用户升级后须重新确认附近展示，旧的定位权限和展示记录不会自动开启新开关。手机预览包独立于正式应用，无需登录，使用固定示例片区和成员；联网时仅向 OpenStreetMap 加载底图，手机定位及正式后台均不参与。

## 真机待验

- Samsung 和 Huawei 上的系统键盘、手势导航和短屏下输入栏，包含表情、图片预览和语音模式。
- 会话与消息长按、语音录制及上滑取消、图片选择、后台及锁屏通知。
- 定位授权、停止分享、弱网地图瓦片与网络恢复。
- 原签名升级和 OTA。当前构建使用临时配置模板，产物为无签名编译候选。
