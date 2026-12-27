# NearTalk 界面规范

## 附近雷达波纹

开启附近展示且位置可用时，或进入模拟预览时，在头像下方显示两圈淡蓝波纹。以「我的位置」为圆心，7 秒一轮，相隔半轮，随雷达平移和缩放。仅改变透明度和缩放，不接收触摸，不改变距离或定位请求。暂停展示、界面退后台、离开附近页、打开雷达设置、系统偏好减少动态时不播放。

## 发现页「附近热聊」

采用 C 版湖畔夜色单卡，整张可点。去除固定地名、厅号、轮播和翻页控件。未选城时提示选择，选定后副标题显示聊天城市。首次手选或主动请求位置建议，需确认后才入群。选城沿用 D 版深蓝面板，支持搜索、点遮罩和返回收起。群内展示当前城市并提供切换与退出入口，通知只显示群名和未读数。

## D 版筛选与短操作面板

附近使用圆角深蓝底、天蓝选中态。仅在线用整行可点的开关，少量互斥选项直接平铺，窄屏可换行或滚动。保留原生单选和开关语义，清楚标注选中状态。消息操作、举报和短确认沿用深蓝底，危险操作单独标色。长表单与阅读页保留浅色背景。轻触空白处或返回只关闭当前浮层，不触发提交或删除。

## 天蓝蓝内测 0.9.69

雾蓝背景延伸至状态栏下方，标题和触控区避开系统图标及挖孔。深灰蓝正文与操作、浅蓝选中态、轻字重。启动页保留「世界很大　我们很近」。附近点真人头像进入个人主页，查看动态、关注或发消息。缩短设置面板，保留展示授权和退出。模拟对话只在本地试用，商家示例单独标广告且不计入人数。注册和首次设密均在输入框旁实时说明要求。

## 天蓝蓝候选 0.9.68

使用本地绘制的雾蓝云层，附近以全屏头像雷达为主。发现、消息、聊天与个人页保留轻字重和浅色阅读面。浮动导航为触控和安全区留出空间。雷达头像可单独选择，密集场景支持拖动、缩放与回中，取消附近列表。右上状态入口保留定位、筛选、停止展示和模拟功能。保持真实与演示数据分离，距离以服务能力和用户授权为准。样式在 development/preview/radar/pine.css，背景在 sky.js。下文的白底与雷达列表规范适用于 0.9.67。

适用范围为当前 Android 内测客户端及内置运营面板。新建或修改界面前读取本文和 [.agents/skills/neartalk-design/SKILL.md](.agents/skills/neartalk-design/SKILL.md)。以真实交互、中文可读性、可触达性和位置隐私为验收依据。

## 入口和取舍

有 `development/` 的仓库先进入该目录。没有此目录的客户端工作树直接从根目录操作。设计令牌以 `app/assets/nine.css` 首个 `:root` 为唯一来源。`app/assets/index.html`、`preview/full/full.css`、`preview/radar/{radar,rooms}.css` 与 `preview/ops/console.js` 在构建时组装。运营面板使用 Shadow DOM，独立使用时的 var 回退值与全局刻度保持一致。不要编辑构建产物。

NearTalk 服务大学城成年用户。附近页突出人与距离，发现页突出本地内容，消息页突出会话和未读状态。采用 Material 3 的可用空间分级思路，保留 NearTalk 主色、正体字标与四项底部导航。运营面板用 Carbon 的信息分组与 Ant 的比例栅格。Fluent 和 Atlassian 只指导间距及命名。全项目共用一套 CSS 变量，不引入外部组件库或远程字体。

## 视觉层级

- 手机端以白底、轻字重与细分隔为主，字标用正体墨色 `--brand`，主操作用深墨色 `--action`。海盐青仅点缀选中状态、聊天气泡和品牌微光，避免合成粗体。每个区块只强调一个主要动作。正文用 `--ink`，说明用 `--muted`，细分隔用 `--line`。背景和次级按钮优先复用 `--page`、`--control-surface`、`--accent-surface`。常规文字对比度目标至少 4.5 比 1，大字、图标和控件边界至少 3 比 1。
- 附近页保留浅色低饱和雷达。蓝、粉描边只作头像辅助，离线灰点另配可读状态。不得用颜色单独传达关键状态。模拟人物只出现在明确标识的预览或测试中。禁止真实坐标、暗示真实方向的地标及默认开启展示。
- 发现页的群聊卡按一个槽位轮播，保留手动切换。列表同一层级共用起始线，姓名和时间分列，摘要可省略。消息角标不能撑开导航。聊天草稿和发送动作在软键盘出现时仍可触达。未读短提示放在雷达顶栏，避开头像和列表。
- 运营总览先放关键指标，再放趋势和服务状态。无数据与数值零区分显示。金额、人数、带宽使用等宽数字并标单位。交互保持可见焦点，考虑减少动画偏好，错误信息就近呈现。

## 令牌速查

下列为 NearTalk 的 CSS 像素取值。表内数字只用于说明，使用时写变量。0、自动尺寸、比例、内容驱动尺寸与安全区可直接使用。

|用途|变量与使用原则|
|---|---|
|间距|以 4 为节奏，首选 `--space-4/8/12/16/20/24/32/40/48`。图标和文字间用 4 或 8，卡内 12 或 16，区块间用 20 或 24。2、6、10、14 仅用于紧凑控件，`--space-hair` 用于光学校正。|
|文字|前缀 `--text-`。badge 10、nav 11 限角标和导航，caption 12、label 13 为辅助，small 14、list 15、body 16 为阅读与输入，section 18、heading 20、title 24 为标题，metric 28、display 32、hero 36、feature 48 限关键数字及大展示。正文行高建议 1.5–1.65，标题约 1.2。|
|圆角|前缀 `--radius-`。micro 2、xs 4、sm 8、control 12、card 16、panel 20、sheet 24、pill 999。圆形头像用 50%。同类操作统一圆角。|
|组件|前缀 `--size-`。图标 sm 16、默认 20、lg 24，图形与触控区分开。主要触控区使用 `--size-touch` 48。桌面紧凑操作可用 dense 36。栏高 bar 62，短屏 bar-short 50，列表把手 row-lg 52，头像大图 avatar 64。|

```css
.feed-row {
  display: grid;
  grid-template-columns: var(--size-touch) minmax(0, 1fr) auto;
  gap: var(--space-12);
  align-items: center;
  padding: var(--space-12) var(--page-gutter);
  border-radius: var(--radius-card);
  font-size: var(--text-body);
}
```

禁止在页面中随意新增固定间距、字号、圆角和控件尺寸，禁止局部重定义刻度。优先调整内容流和布局。确需新增公共刻度时，修改根令牌并说明用途，补充检查及截图。静态检查识别主要 CSS 声明中的 px、em、rem 和已知变量，覆盖当前 app/assets、preview/full、radar、ops 的 HTML、CSS 和 JS 内嵌声明。历史特例按文件、属性、值和出现次数冻结于 `design/geometry.json`，只减不增。媒体查询、图标路径、雷达位置计算和脚本动态样式需另外复核。检查器不能替代浏览器排版。

## 布局和响应

|可用区域|规则|
|---|---|
|手机宽 ≤360|左右各 16，单列。先收窄装饰与间距，保留文字、返回、语音和发送。常测 320 和 360。|
|361–599|页边距 20。字标、页标题、卡片、搜索框和列表使用同一 `--page-gutter`。底栏四等份居中。|
|600–839 与 ≥840|分为中等和宽屏验证区间。社交主界面维持居中单列，最大宽 `--size-shell` 520。后续确需双栏时按可用容器宽度评估。不能为填满屏幕拉伸头像或消息气泡。|
|高度 ≤500|短屏导航预留 50 加底部安全区。雷达和操作可分栏。聊天使用可变高度和可滚动消息区，检查 320×380 及 740×360。|
|运营页 ≤760|顶部横向可滚动导航。24 份内容宽，指标每项占 12 份，主图区占 24 份。|
|运营页 761–1080|侧导航，指标两列，图表按可读宽度堆叠。|
|运营页 ≥1081|侧导航，四项指标各占 6 份，成对内容各占 12 份。采用 CSS Grid 等分实现，列间通常留 16。|

底栏与主体同步扣除 `env(safe-area-inset-bottom)`。避免固定视口外的额外 body 留白。长文本区使用 min-width 0，必要时允许换行或提供查看全文路径。不要为解决拥挤禁用系统文字缩放。

## 验收流程

1. 在独立环境准备 Node 24、Chromium、中文字体、OpenSSL。设置 NT_SERVICE 为已检出的 ntlab03 本地绝对路径，运行 `(cd "$NT_SERVICE" && bash lab/bundle.sh)`。开发仓库进入 development 后执行 `npm ci --ignore-scripts`。独立客户端工作树需通过 NODE_PATH 提供同版本 Playwright。只用回环服务、临时数据库、合成账号，串行运行。
2. 使用 `NT_VISUAL_DIR="$PWD/build/before" bash design/render.sh` 留基线。新状态必须加入 `preview/full/tests/visual.cjs`。改完执行 `node design/check.cjs --fix`、`node design/check.cjs`、`bash design/render.sh`。开发仓库可直接运行 `npm run design:fix` 或只检查 `npm run design:check`。等值替换后仍有异常时，修源码再运行。
3. 打开 `build/visual/report.json` 和 PNG，逐一比对受影响页面。检查左右边线、分组留白、主次字号与对比、控件触达、头像覆盖、角标、抽屉与导航衔接、输入框和安全区。对长昵称、空列表、失败状态、弹窗及大字体做相应专项检查。发现问题必须修正，重新截图，禁止用单次静态检查宣布通过。
4. 开发仓库用 Java 21、Android SDK 35 执行 `npm test`，复查未签名 APK 内的页面。浏览器模拟不能确认真机输入法、通知、系统字体、定位和实际 WebView 差异。记录尚未实机验证的项目。设计变更不授权任何发布。

## 依据和边界

项目规则为本地选型，避免把平台原生 dp、pt 和 WebView CSS 像素等同。六个官网页面在本轮访问受限。以下列出官方入口以及核对过的相关公开实现或文档，未声称通读全部站点。

- [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/layout) 原文未能访问。安全区和可读性采用本项目要求，未引用 Apple 数值，iOS 独立适配待复核。
- [Material 3](https://m3.material.io/foundations/layout/overview) 参考 AndroidX [窗口分级](https://github.com/androidx/androidx/blob/androidx-main/compose/material3/material3-window-size-class/src/commonMain/kotlin/androidx/compose/material3/windowsizeclass/WindowSizeClass.kt) 与 [自适应布局](https://github.com/material-components/material-components-android/blob/master/docs/adaptive/CanonicalLayouts.md)。
- [Fluent 2](https://fluent2.microsoft.design/layout) 参考 [间距实现](https://github.com/microsoft/fluentui/blob/master/packages/tokens/src/global/spacings.ts) 的主刻度和小步调整。
- [Carbon](https://carbondesignsystem.com/elements/spacing/overview/) 参考 [间距](https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/elements/spacing/overview.mdx) 与 [2x Grid](https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/elements/2x-grid/overview.mdx) 的分组逻辑。
- [Atlassian](https://atlassian.design/foundations/spacing/) 核对 [@atlaskit/tokens 20.17.0](https://www.npmjs.com/package/@atlaskit/tokens/v/20.17.0) 的 atlassian-spacing.js，借鉴统一变量管理。
- [Ant Design](https://ant.design/docs/spec/layout/) 参考 [布局](https://github.com/ant-design/ant-design/blob/master/docs/spec/layout.zh-CN.md) 和 [Grid](https://github.com/ant-design/ant-design/blob/master/components/grid/index.zh-CN.md)，仅采用 24 份比例。
