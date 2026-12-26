# NearTalk 项目记忆

[最新开发进度](https://github.com/jxry20261002-cpu/neartalk-demo/tree/project-memory) · [历次验收](development/LAUNCH_CHECKLIST.md) · [开发验证](https://github.com/jxry20261002-cpu/neartalk-demo/actions/workflows/neartalk-dev.yml) · [项目记忆刷新记录](https://github.com/jxry20261002-cpu/neartalk-demo/actions/workflows/project-memory.yml)

**阶段**　面向成年人的附近社交，优先在大学城进行 Android 邀请内测。iOS、商业化和正式上线尚未排期。新对话从本文、[协作约定](AGENTS.md) 和最新验收记录开始。先对照远端两个分支的提交，再判断当前版本。

## 0.9.60 制包与备份

[制包工作站](development/release/README.md) 和 [验收记录](development/LAUNCH_CHECKLIST.md) 见 codex/unified-release-0960 分支。0.9.60（92）已使用原签名制包，受控的第二工作区已保存加密副本并完成跨环境恢复试签。核对了 88 与 92 同一签名、双指纹和加密更新解包。手机端仍为 88，未分发 92，未切换服务器证书。

开发验证只用独立测试应用。正式签名限定在有授权材料的工作站，公开仓库和公开 Actions 不得存放密钥、私有地址、密封归档或正式安装包。新的云工作区不会自动获得签名权限。私有 Actions 未启用，原工作站继续保留。新版本需重新审核候选摘要、版本递增和证书策略。分发与换证分别授权。

## 从哪里继续

| 要做的事 | 当前入口 | 核对重点 |
|---|---|---|
| Android 客户端 | [development](development/README.md) 下的 app、preview/full、preview/multi、preview/radar | [清单](development/preview/full/AndroidManifest.xml) 定义包名和版本。先看 [构建流程](development/build-ci.sh)，检查最终组装的页面 |
| 调整界面 | [设计规范](DESIGN.md) 和 [设计 Skill](.agents/skills/neartalk-design/SKILL.md) | 用实际渲染截图对比，包含小屏、横屏、长昵称和输入状态 |
| 内测服务和运营数据 | [ntlab03 分支的 lab](https://github.com/jxry20261002-cpu/neartalk-demo/tree/ntlab03/lab) | Node.js 24、SQLite、HTTPS 和实时连接。核对服务兼容性、权限和迁移 |
| 核实发布 | [内测发布流程](https://github.com/jxry20261002-cpu/neartalk-demo/actions/workflows/ntlab03.yml) 与 [验收记录](development/LAUNCH_CHECKLIST.md) | 对照源码、更新清单、部署任务、实际可用性和真机反馈，逐项记录 |
| 追溯旧设计 | 根目录 app、server、release-history 和早期交接资料 | 0.9.24 的包名、紫色方案、地图和下一任务均属历史，不能据此切换当前内测身份 |

## 需要延续的产品决策

- **附近**以距离雷达为主，保留列表与展示开关。只使用大致区域。尊重停止展示、拉黑和隐私限制。最近下线的可见用户最多保留一小时，离线用灰点。模拟头像仅用于独立预览。
- **发现**承接附近群聊和动态。群聊入口采用紧凑轮播。发布动态可选位置。保留评论、关注和资料访问。个人页只有头像触发本人详情，姓名附近空白处不触发。
- **聊天**优先确保私聊、群聊、图片、语音及断线后的消息顺序、去重与未读一致。保留置顶和删除，不恢复会话免打扰。切网和后台回收后分别检查消息、声音、角标。
- **会员**按北京时间每天共 60 分钟免费前台时间，前台不聊天也计时，后台暂停。用尽后限制发送私聊和群聊消息，仍能接收消息、浏览、发动态和评论。审核、举报、拉黑、隐私与安全操作保持免费。
- **视觉**采用正体 NearTalk 字标、松绿色操作、白底绿色气泡图标。启动语为「世界很大，我们很近」，冷启动约 2.5 秒，支持跳过。0.9.60 候选版的常驻通知和聊天通知统一采用新版气泡标识，状态栏小图采用单色气泡、镂空字母和圆点，通知大图复用桌面图标。改动以设计规范和实际触控体验验收。
- **容量**万人同时在线是架构目标。曾在隔离实验中评估 PostgreSQL 和 Redis，不能据此宣称已迁移或已通过万人压测。报告需区分在线、前台活跃、消息频率、媒体占比、持续时间和公网带宽。

## 四轮优化后端已部署，手机端仍为 0.9.56

| 继续开发的入口 | 固定提交 | 基线 |
|---|---|---|
| [0.9.60 候选客户端，未分发](https://github.com/jxry20261002-cpu/neartalk-demo/tree/candidate/0.9.60-client/development) | [c5d6b3c](https://github.com/jxry20261002-cpu/neartalk-demo/commit/c5d6b3c21aed0b37dc3dade9113e864f9c38b2b6) | main 4e04c9f6 |
| [内测服务端](https://github.com/jxry20261002-cpu/neartalk-demo/tree/ntlab03/lab) | [91d309c](https://github.com/jxry20261002-cpu/neartalk-demo/commit/91d309c72225a59acae253b893b2ecc302d19849) | ntlab03 2025a984 |

ntlab03 已从 2025a984 快进到 91d309c。[后端部署](https://github.com/jxry20261002-cpu/neartalk-demo/actions/runs/51898766749)、[0.9.56 联合验证](https://github.com/jxry20261002-cpu/neartalk-demo/actions/runs/51898766746) 和 [部署后完整巡检](https://github.com/jxry20261002-cpu/neartalk-demo/actions/runs/51898920641) 均通过。main 的 Android 源码和更新清单保持版本码 88，未分发 92。

- 切换前已归档原后端，按原有部署流程在服务器上先备份程序、停服复制数据库，再切换并进行 HTTPS 健康检查。回执摘要与隔离回归构建一致。备份还原演练只使用模拟数据，未读取或恢复真实用户库。
- 部署后公网证书、服务心跳和 88 更新清单正常。巡检时证书剩余 27 天，需尽快安排 88 客户端的证书信任迁移和轮换。旧版隔离测试覆盖保留登录及私聊、双厅群图、增量同步、断线未读、语音和 32 张界面截图。200 条本机连接短测和 500 个模拟账号测试均不能推算公网容量。
- 下一步在华为 Mate60、三星 S23 上用已安装的 0.9.56 验证登录、收发、锁屏、切网与角标。0.9.60 的通知图标、待发文字和界面变化仍需原签名手机包及单独的分发授权。见 [四轮验收清单](https://github.com/jxry20261002-cpu/neartalk-demo/blob/c5d6b3c21aed0b37dc3dade9113e864f9c38b2b6/development/LAUNCH_CHECKLIST.md)。后续向 ntlab03 推送 lab 变更会触发部署，需另行授权。
- 0.9.60 候选客户端将失败私聊文字与输入草稿分开保存，沿用 Android Keystore 和七天期限。回到会话先核对原消息编号，结果未明由本人重试。图片、语音不加入跨重启待发存储。
- 服务保留协议 12。新版声明增量和群图能力。配置 NT_MEMBER_LIMIT 只调整新账号的编号上限，默认 200，可调至 500。旧版后台未读快照仅包含其支持的编号。验证旧端迁移和实际容量前保持默认值。
- 新后端采用群消息展示 24 小时、定时分批清理的策略。隐藏动态的图片从维护首次观察到隐藏时起至少保留七天，待审举报优先。注销经过申请、人工核验、本人最终确认后失效并匿名化，保留编号、必要审计和历史通信。放量前需复核留存条款、处理时限和回滚方案。

## 重要沿革

| 内测阶段 | 关键变化 |
|---|---|
| 0.9.31–0.9.41 | 分块更新与断点续传、社交雷达、群聊迁至发现、前台计时、运营后台，随后移除高德 |
| 0.9.42–0.9.44 | 带宽观测、增量同步、附近群聊名称与视觉调整 |
| 0.9.50–0.9.52 | 客户端继续兼容现有 SQLite 服务，加入群聊图片和头像资料交互，建立隔离开发验证 |
| 0.9.53–0.9.54 | 未读恢复、提醒去重、加密文字草稿、设计规范与截图检查 |
| 0.9.55–0.9.56 | 四个主页面更新，修正个人主页触控范围，统一图标和启动页 |

0.9.56（版本码 88）有 [联合验证](https://github.com/jxry20261002-cpu/neartalk-demo/actions/runs/51874684728)、[主分支复测](https://github.com/jxry20261002-cpu/neartalk-demo/actions/runs/51875167825) 和 [内测部署](https://github.com/jxry20261002-cpu/neartalk-demo/actions/runs/51874928783) 记录。后续进度见页首链接，勿把此处的历史节点当作最新版本号。

## 待核实与后续顺序

1. 优先复核断网补发、重复提醒、群聊与私聊未读。三星 S23、华为 Mate60 分别验收覆盖安装、账号保留、图标裁切、启动过渡、切网、锁屏和后台通知。详见各版未勾选项。
2. 发布前检查证书有效期与轮换兼容、原签名、包名、版本码和旧客户端升级。正式放量前补齐迁移还原演练、账号注销、内容治理、隐私和合规核查。
3. 有明确授权后再安排隔离公网压测，记录延迟分位数、失败率、资源与带宽余量、恢复结果。继续优化多人雷达、图片传输、动态评论和登录体验。
4. 项目资料的私有云盘归档与代码交接分开。跨会话读取、自动同步需单独验证。不要将私人资料放进公开仓库。

## 如何维护这份记忆

**开发结束时**，开发者或代理把已确认的长期决策、变更原因、已验证范围和遗留项写回本文或对应的验收清单，随开发提交推送。没有事实变化时不必改写。撤销或替代旧决策时同步更新原段落。未确定的建议和临时排障过程不要写成既定规则。

**推送之后**，[GitHub Actions](.github/workflows/project-memory.yml) 在 main 推送及两个分支的开发验证、内测发布流程结束后，读取最新提交、版本和对应任务结果，维护独立的 [project-memory 分支](https://github.com/jxry20261002-cpu/neartalk-demo/tree/project-memory)。每个分支展示最近 8 次提交的日期、涉及模块和差异链接。历史快照保留在 Git。只写生成页，不回写业务分支。未推送的工作、聊天决策和真机体验无法自动推断。

**核对与恢复**，若自动页落后，先查刷新记录，在 main 手动运行「NearTalk 项目记忆」。本地可在主分支检出目录执行以下只读验证，需 Python 3、Git 和已获仓库读取权限的 GitHub CLI。

```bash
git fetch origin refs/heads/ntlab03:refs/remotes/origin/ntlab03
python3 -B scripts/test_project_memory.py
python3 -B scripts/project_memory.py
```

**权限边界**，公开文档仅留可公开的结论与链接。不得记录凭据、服务器地址、核对码、个人信息、真实聊天或未脱敏日志。推送项目记忆不授权部署。向内测服务分支推送 lab 变更或部署工作流会触发发布，需事先取得当次授权。发布前先隔离测试，确认备份、兼容性和回滚方案，不得清除用户数据或更换签名来处理升级问题。
