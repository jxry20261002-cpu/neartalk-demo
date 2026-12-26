# 0.9.55 四页设计预览

用于定方向的离线交互稿，独立于手机构建。仅用合成数据。右上角可以切换 0.9.54 的静态对照图，返回方案后可切换标签、选择雷达头像、距离、群卡、搜索会话、点头像打开详情。发布、发送、支付和设置只作展示。用户信息、图片及在线人数均为示例，不接入网络或存储。

在仓库根执行以下命令。BASE 指向 0.9.54 的 design/render.sh 生成的模拟截图目录，OUT 指向本机临时目录。禁止嵌入真实账号截图。使用 Node 24、开发仓库依赖和 Chromium。

```bash
mkdir -p "$OUT"
node docs/design/055/build.cjs "$BASE" "$OUT/NearTalk-055.html"
NODE_PATH="$PWD/development/node_modules" node docs/design/055/verify.cjs "$OUT/NearTalk-055.html" "$OUT"
```

个人主页误触修复在客户端源码中独立实现，测试覆盖个人页资料、头像入口与编辑入口。视觉稿中的插画和交互未进入 APK。
