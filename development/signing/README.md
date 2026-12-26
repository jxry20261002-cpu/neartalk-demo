# NearTalk 自动签名

用户决定取消逐次手机确认。签名只生成候选件。发布、部署、换证均需单独授权。旧的手机演练、sign.yml.example 和 enroll.py enroll 不在新流程中。不得将正式材料上传到 GitHub 或写进工作流、文件包与日志。

## 开发端

使用 Python 3.11+、cryptography 和已登录的 gh。以下命令在本目录执行。

- 用 `bash dispatch.sh verify` 验证 97。私库 automatic.yml 用固定的 97 源码及临时身份编译、签名、解包，不留 APK。工作流只保留无密钥的输入目录一天。
- 正式候选请求用 `bash dispatch.sh candidate 主分支完整提交 主分支推送验证编号 版本码 版本名`。开发验证必须是同一 SHA 的 main push 成功记录。任务只提供版本与提交，不能指定下载地址、脚本、签名材料或发布目标。候选件附默认版本说明，发布前可按授权补充清单文案。
- 私库成功表示输入准备完毕。必须核对独立签名站的完成回执和候选摘要，才能确认签名成功。未接入原机期间只能使用 verify，不可用临时身份给手机升级。

## 仅在原签名机接入一次

1. 保留已发布的 97 原件。用独立受控账号固定本目录经过审核的只读副本，不随远端分支自动更新。准备 gh 只读访问两个仓库的内容与 Actions，JDK 21 的 java 和 javac、Android SDK 35、zip、Python 3.11+ 及 cryptography。设 JAVA_HOME、PATH、ANDROID_HOME、NT_JAR，后者指向 nv-websocket-client 2.14。程序校验依赖摘要。需要 GitHub API 和 Actions 构建产物下载权限，不需要入站端口、手机、域名或 ECS 登录。
2. NT_97_LAB 指向 ntlab03 的 4a09fc5b85c239b1801fd6b723caa4bf1cc4c57a 中的 lab 目录，含 large.json 与 large.bin。在原机通过环境变量指定仅当前账号可读的文件。NT_VAULT、NT_RECOVERY 可读取旧 station.py 的备份，也支持 NT_SIGN_KEY（DER PKCS8）、NT_SIGN_CERT（DER）及 NT_UPDATE_FILE（32 字节）。NT_HOST_FILE、NT_PIN_FILE、NT_NEXT_FILE 分别指向与 97 一致的主机与双指纹文件。
3. NT_NEW_VAULT、NT_NEW_RECOVERY 指向不同 0700 非 Git 目录中的新文件。运行 `python3 -B enroll.py backup`，校验原签名、旧包、更新密钥及双指纹并验证加密备份可回读。分开保管备份与凭据，异地验证恢复。签名站只使用核验过的工作副本，保留独立备份。不要执行 enroll 子命令。
4. 先在独立签名站运行 `python3 -B auto.py verify --run 新的演练任务号`。如 GitHub 构建包下载不可用，可在无密钥机器用固定的 prepare.sh 从相同提交准备目录，受控转入后追加 `--input 目录`。站端要求文件清单和摘要与本次任务完全一致。此模式只使用临时身份。需要同时保留 development/preview/multi/BlockUpdate.java 用于兼容测试。
5. 完成原机恢复和读权限验证后，设置 NT_AUTO_HOME 为归签名账号所有、权限 0700 的全新绝对路径，不可在 Git 下。用 `python3 -B auto.py init` 核对 97 身份后初始化。用独立服务管理器启动 `bash watch.sh`，每分钟拉取一次，或定时执行 `python3 -B auto.py once`。保留 NT_NEW_VAULT、NT_NEW_RECOVERY、NT_97_LAB、NT_AUTO_HOME 和工具路径。独立账号须能持续运行，临时会话结束后不能保证运行。不得将工作站注册成通用 Actions runner。

签名站只接受固定私库提交和所有者账号、最新一次成功的 candidate、首次执行、站点初始化后且一小时内的申请。拒绝重跑、测试任务提升、版本倒退和重复签名。校验公开仓库身份与 main、开发验证工作流内容、源提交、私库输入摘要、包名、版本、97 旧包、原签名和更新密钥。只读取规定的 20 个输入文件，不运行候选提交里的构建脚本。默认自动下载并核对归档，受限时可把独立输入放入 NT_AUTO_HOME/inbox/任务号。新增文件或变更工作流后需复核并更新固定策略。

每次只处理一个候选版本。state.json 记录任务与摘要，candidate-版本码 仅含 large.bin 和 large.json。签名前预留版本，失败后若停在 reserved，先核对有无已产出的候选件，禁止直接清空状态重新签名。服务异常时检查执行结果并恢复进程。回退时停用轮询并撤回只读权限，保留状态和原有签名材料。

签名站信任已授权的 GitHub 所有者账号及其 main 代码。两个仓库的写权限可能由同一连接持有，自动化无法替代账号防护或独立代码审核。签名站不写仓库、不部署、不提供自动发布或取回候选包的公网接口。

## 测试

在独立环境用 `bash prepare.sh 仓库根目录 新输入目录` 组装 97 样本。运行 `python3 -B test_signer.py 输入目录 依赖jar` 和 `python3 -B test_auto.py 输入目录 依赖jar`。后者模拟远端任务和基线，临时改动测试清单递增版本，检查拒绝路径、重复轮询及临时签名验证。所有测试包和测试密钥随临时目录清理。
