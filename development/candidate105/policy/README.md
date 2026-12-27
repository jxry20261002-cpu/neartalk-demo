# 内测隐私说明

安卓端与官网共用 privacy.txt。用户协议使用 terms.txt。文稿供内测审阅，主体、联系方式、期限及生效日期仍待核定。上线时按实际服务和手机更新清单同步核对版本说明。不要提前把 105 的保护范围写成现网能力。

从 development/candidate105 执行 python3 policy/render.py 刷新注册和设置中的政策全文，执行 python3 policy/render.py --check 校验。完整验证脚本 verify.sh 在编译前检查一致性，在隔离服务上检查移动端的两个入口和返回操作。设置页和注册页的首屏摘要、聊天页的安全码说明仍需随政策审阅。

官网使用原草稿的本地媒体。把网站项目归档中 site/assets 内的三个 WebP 与一个 MP4 放入 policy/website/source/assets，执行 bash policy/website/rebuild.sh 得到 site/index.html 和可离线打开的 deliver/NearTalk.html。进入 policy/website，用仓库的 Playwright 和本机 Chromium 运行 node guard.cjs 和 node audit.cjs。两个脚本以隔离页面检查隐私区、跳转、弹窗、正文和常规网页交互。不会部署到互联网。
