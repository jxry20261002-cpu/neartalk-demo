# NearTalk 国内邀请内测 0.9.79

Android 版本码 113，应用 ID `app.neartalk.lab04`。本目录保存线上版本对应的源文件、内测政策原文和隔离回归。保留 105 目录作覆盖升级基线。协议 12 的 build 字段仍为 105，不能用该字段判定手机是否更新。

## 复验

1. 将 main 与 ntlab03 分别检出到客户端目录和其下的 service 目录。也可把 NT_SERVICE 指向独立检出的 ntlab03 绝对路径。
2. 按 neartalk-dev.yml 准备 Node 24、JDK 21、Android SDK 35 和 Chrome。服务端仓库根目录执行 `bash lab/bundle.sh && bash lab/test.sh`，仅使用临时目录和合成数据。
3. 在 main 的 development 下执行 `npm ci --ignore-scripts && npm test`。前段为历史基线，后段编译本目录，使用锁定依赖还原 OpenPGP。隔离包仅连接回环地址，未包含正式凭据。源文件中的主机和证书字段为占位符。
4. 在本目录执行 `python3 -B policy/render.py --check`，检查两处隐私说明。正文以 privacy.txt 和 terms.txt 为准，未发布官网。

覆盖测试在相同的浏览器上下文中分别加载 105 和 113 资源，检查信任、会话、草稿和双向私聊。该测试不包含真实 Android 安装器和硬件密钥库。真机情况见 [验收清单](../LAUNCH_CHECKLIST.md)。需要正式签名或连接生产环境时另行确认。
