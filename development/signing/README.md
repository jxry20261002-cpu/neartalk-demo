# NearTalk 独立签名入口

本目录仅含无密钥工具。公开仓库不执行签名。私有仓库必须独立，禁止从公开仓库 fork。开发端只发起任务，不能读签名材料。未通过下述接入验收之前保留原发布机。

## 一次性配置

1. 在同一 GitHub 账号创建私有 neartalk-signing。默认分支 main 的文件必须恰好是本目录 signer.py、prepare.sh、sign.yml.example（最后一个放在 .github/workflows/sign.yml）。审核三个文件并记录私库提交 SHA。禁用强推与删除，限制更改工作流的权限，保护 main。创建 android-signing 环境，仅允许 main 分支，配置指定审核者，关闭管理员绕过。开发侧仅授权读取签名任务所需元数据、读取产物和发起 Actions。若套餐不支持这些保护，停止配置，不降级为普通仓库 Secret。
2. 在原工作站核对本目录代码。用受控环境变量指定文件路径，材料文件仅本用户可读，禁止写入仓库、工单、日志或聊天。使用 Python 3、cryptography、JDK 21、Android SDK 35 和已登录的 gh。NT_97_LAB 指向从 ntlab03 提交 4a09fc5b85c239b1801fd6b723caa4bf1cc4c57a 取出的 lab 目录，包含 large.json 和 large.bin。签名材料优先使用原 station.py 的 NT_VAULT 和 NT_RECOVERY，也支持 NT_SIGN_KEY（DER PKCS8）、NT_SIGN_CERT（DER）及 NT_UPDATE_FILE（32 字节）。NT_HOST_FILE、NT_PIN_FILE、NT_NEXT_FILE 分别为主机和两枚大写指纹，保持与 97 一致。
3. NT_NEW_VAULT 与 NT_NEW_RECOVERY 指向两个不同、非 Git、权限 0700 的目录中的新文件。执行 python3 -B enroll.py backup，核验 97 原签名与更新包，生成新的加密备份并回读。备份与恢复材料分别保存在独立受控介质，原文件保留。再次用独立恢复副本执行核验后才能移交。
4. 仅在所有者允许原机将签名材料写入上述受保护环境后，指定 NT_APPROVED_COMMIT 为已审查的私库 main 完整 SHA，执行 python3 -B enroll.py enroll。工具验证私库可见性、文件集、分支、环境审核和空 Secret 列表，拒绝覆盖。材料由 gh 通过标准输入接收，不显示。若 GitHub 无权限请停止，禁止通过聊天转交。
5. 从开发环境执行 bash dispatch.sh verify，人工核对 97、客户端 b8a666be65da479cbb45079cd8f824a860124219 和签名工作流的提交后再批准。验证任务必须通过旧包解密、签名比对、同版本重建和更新包解包，且无发布产物。换一个没有原机文件的开发环境再次验证。此前不得宣称统一签名已启用。

## 每次新版本

审核开发验证通过的完整提交与版本号。执行 bash dispatch.sh candidate 完整提交 版本码 版本名 '更新说明'。审核者核对候选源代码与准备任务，特别检查网络、日志、更新密钥和位置权限。签名任务使用隔离运行器重新编译，密钥仅在最后签名步骤注入；原始 APK 随临时目录移除。仅取 encrypted-ota 中的 large.bin、large.json。核对运行提交、文件长度、SHA-256 及版本严格递增。签名不等于授权发布。获明确发布授权后再备份并更新 ntlab03，核对部署回执及公网版本。不要把开发端连接配置成私库管理员。

## 离线自测

在仓库根设置 ANDROID_HOME 和 Java 21，指定不存在的临时目录作为 OUT，并准备经过 SHA-256 校验的 nv-websocket-client 2.14 jar。执行 bash development/signing/prepare.sh "$PWD" "$OUT" 和 python3 -B development/signing/test_signer.py "$OUT" "$NV_JAR"。测试使用临时身份，仅针对 97 源码，不产生可分发安装包。
