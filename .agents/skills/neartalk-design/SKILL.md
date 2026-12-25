---
name: neartalk-design
description: Create or change NearTalk Android WebView pages, radar, social views, forms, overlays, shared tokens and operations dashboards. Use for UI implementation, responsive fixes, screenshots and visual reviews. 在新增或修改界面、排版、交互状态与视觉验收时使用。
---

# NearTalk 界面开发和验收

1. 从仓库根读 AGENTS.md、DESIGN.md 和当前源码的 app/assets/nine.css 首个 :root。存在 development/ 时先进入该目录。以当前组装链为准，跳过存档入口。记录入口、受影响组件、成功和失败状态、应验证的屏宽。
2. 在修改前生成基线。用两个不同的 NT_VISUAL_DIR 保存改前、改后截图。复用下方命令。只在本机隔离服务、临时数据库与合成账号上运行。禁止访问真实账号、发送真实通知、抓取线上截图。
3. 先复用已定义的颜色、间距、字体、圆角和组件尺寸。用 grid、flex、minmax、逻辑边距和 safe area 约束布局。只在跨组件确实需要时扩展根刻度，说明原因，并同步规范与校验。不得扩大 geometry.json 额度。
4. 新页面或新状态必须先扩展 preview/full/tests/visual.cjs。沿真实交互打开对应界面，等待业务内容、字体、布局稳定，再用 snap 采集。至少覆盖最窄手机、常用手机、相关断点两侧。表单增加短视口，弹窗验证返回和焦点，管理页增加宽屏。用几何断言固定本次修复。
5. 运行检查。先解释失败，再用 --fix 替换完全等值的刻度。对齐、拥挤、层级、裁切或尺寸不当要主动修正源文件，直到重跑通过。禁止隐藏元素、压缩字体、删断言或改截图来掩盖失败。
6. 用图像查看工具逐张看改动相关截图，核对 DESIGN.md 验收表，对照基线。脚本通过不能代替看图。交付前运行完整 npm test（开发仓库），记录截图目录、视口、修正项和未覆盖真机项。失败时保留证据并说明阻塞。不得自动发布。

## 执行

在有 Node 24、Playwright、ws、Chromium、中文字体和已构建的隔离服务环境中执行。NT_SERVICE 指向本地内测服务源码目录。安装方式见 DESIGN.md。两个测试进程不能同时使用同一组端口。

```bash
if [ -d development ]; then cd development; fi
node design/check.cjs
NT_VISUAL_DIR="$PWD/build/visual-before" bash design/render.sh
# 修改后
node design/check.cjs --fix
node design/check.cjs
NT_VISUAL_DIR="$PWD/build/visual" bash design/render.sh
```

完整测试从临时 APK 解包再截图。检查 report.json 的 failures、页面异常和渲染结果。不得把模拟 WebView 或缩短视口描述为手机实测。
