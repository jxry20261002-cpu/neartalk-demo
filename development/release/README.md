# NearTalk 制包工作站

开发使用 codex/unified-release-0960 分支。现有 GitHub Actions 开发验证运行 development/check.sh，测试应用为 org.example.stationfixture，测试密钥随临时目录清除。公开仓库无需访问原签名或正式更新密钥。模板签名只适用于单独的私密环境。

## 一次性迁移

在原发布机审查并固定本目录版本。安装 JDK 21、Python 3.10+、cryptography 42+ 和 Android Build Tools 35.0.0，设置 ANDROID_HOME。私有输入在 Git 之外，使用绝对路径。只传本地路径，不在终端、对话、CI 或仓库打印密钥。

1. 设置 NT_APK_88 或保留默认原环境目录，NT_UPDATE_FILE 指向原更新密钥，NT_KIT_ZIP 指向经独立核验的双指纹签名工具包。只接受已固定摘要的原包和工具包。
2. 选用原 NT_SIGN_KEY 与 NT_SIGN_CERT（PEM 或 DER），或 NT_KEYSTORE、NT_KEY_ALIAS、NT_KS_PASS_FILE。需要独立密钥口令时另设 NT_KEY_PASS_FILE。密钥库方式只备份应用签名这个别名的密钥及证书，保留源库原件。
3. NT_VAULT、NT_RECOVERY 指向不同私密目录下尚不存在的文件。NT_OUTPUT 指向新目录。父目录应预先创建，仅属主可写。优先将恢复凭据单独存入受控保管设备。三者都不能放在 Git 工作树。
4. 在原环境执行下列命令。backup 先匹配 88 的原签名、密钥和更新资源，生成 AES-256-GCM 归档和独立随机恢复密钥，回读解密并重新核验。验证失败时保留原始材料。不要重跑覆盖已有备份。

```sh
umask 077
python3 -B station.py backup &&
python3 -B station.py verify &&
python3 -B station.py finish
```

也可首次直接运行 `python3 -B station.py migrate`，内部依次完成备份、回读验证和制包。独立保管恢复密钥，并把加密归档复制到另一处受控存储，离线试还原成功后再结束原环境。切勿把两份材料一起交给聊天或放入公共网盘。旧材料保持只读。

后续受控机器只需本目录和已安全挂载的 NT_VAULT、NT_RECOVERY，指定新 NT_OUTPUT 执行 verify 与 finish。密钥只在受控机器解密。完成后检查 SHA256SUMS、原签名及双证书真机升级，禁止直接上传。备份用于恢复签名身份和本次指定版本。新版本应单独审查包名、递增版本码、基准包、更新格式和候选摘要，禁止自动签名任意提交。

## 故障恢复

如果没有原环境或加密备份与独立恢复密钥，停止制包。不得换签、改写线上更新清单或切换 TLS。还原时创建新的输出目录，保留原件。发生异常时清理受控临时目录前先检查是否有其他任务正在运行。

## 可选的私有 Actions 签名

公开仓库的 GitHub Actions 只做隔离测试。private-signing.yml.example 不在工作流目录下，不会自动运行。工作站本地模式可以独立使用。启用托管模式需要仓库所有者有权使用私有仓库环境保护与密钥管理，并接受受保护的 GitHub 托管运行器在签名期间能读取签名密钥和正式更新密钥。该方案不提供硬件密钥隔离。不能满足这些条件时保留离线模式。

1. 先完成原机备份、异地保管和独立试恢复。仅在自有独立私库 jxry20261002-cpu/neartalk-signing 的受保护 main 放入经审查的 station.py、private_ci.py，及把 private-signing.yml.example 原样放到 .github/workflows/sign.yml。只保留这三个文件。只授权受信任维护者，禁用不必要的集成，保护工作流变更。
2. 创建空的 android-signing 环境，限制为仅 main 分支，配置必要审核人，禁止管理员绕过。每次人工核查提交与工作流内容后再批准。不要复用线上部署环境。原机 gh 需能查看保护设置并写该环境的密钥。将 NT_APPROVED_COMMIT 设为独立审查的私库完整提交号，NT_RESULT_KEY 设为受控目录下的全新文件路径。
3. 经授权启用托管后才单独执行 `python3 -B private_ci.py provision`。它不新建仓库、不修改权限、不覆盖已有密钥，检查私库和审核规则，再将重加密的工作副本分片、工作密钥和成品加密密钥写入环境 Secrets。离线恢复密钥不会上传。工作密钥与分片均在同一签名权限边界内。若中断，应核查该环境中的部分配置并人工处理，不能将其当作成功。保护规则不可用、GitHub 返回信息不全或权限不足时保持离线模式。
4. 只有在上述私库手动触发 sign.yml 并获环境批准后才能制包。托管任务不读取外部候选分支、不创建 Release，仅保存加密制品一天。受控工作站获取制品内的 result.ntsealed，设 NT_SEALED、NT_RESULT_KEY 及全新 NT_OUTPUT 后运行 `python3 -B private_ci.py result`。成品密钥只用于还原制品，不能代替原签名备份。不要将其传入对话。
5. 更换版本须重新审核版本配置与密封输入。工作站保留原签名身份，签名与上线分别授权。私库、环境规则或人员变动时暂停并重新检查。不能将私库改为公开。
