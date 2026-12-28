# 天枢房产开发与独立验收

[仓库规范](../../AGENTS.md) · [团队协作](../../.agents/skills/tianshu-dev-team/SKILL.md) · [业务原型](../../docs/reviews/assets/2026-12-27-saas/workspace.html#personal) · [研发任务](../../docs/reviews/assets/2026-12-27-saas/backlog.csv) · [阶段验收](../../docs/reviews/assets/2026-12-27-saas/engineering.md)

## 怎样分工

主会话保留需求判断、架构、资源和集成责任。按任务需要分配开发、审查和验收三个项目角色。文案改动不必多人并行。跨模块改版先把原始预期写成用户可操作的验收条件，包含拒绝和恢复。开发者与验收者分别推导期望值。真实生产写入、外发、改配置和部署仍需独立的授权。

| 谁负责 | 接收什么 | 交出什么 |
|---|---|---|
| 主会话 | 业务目标、适用空间、真实入口和版本 | 比较方案、量化基线、验收条件、单一修改人、回退办法 |
| [开发](../../.codex/agents/tianshu_estate_dev.toml) | 明确的模块范围和接口约定 | 可复验差异、原失败用例与自测，不签认自己改的模块 |
| [审查](../../.codex/agents/tianshu_estate_review.toml) | 需求、所有变更和待测版 | 只读追踪入口到最终写入、异步作业和权限范围，按影响报告事实与证据 |
| [独立验收](../../.codex/agents/tianshu_estate_qa.toml) | 原始用例、运行环境、源码指纹 | 单独构造反例，重跑用例并比对结果与副作用，记录实际执行数和未验证项 |

每次交接把任务号、实现者、复验者、环境、候选版本、已测结果、失败条件、证据和下次操作写在任务记录。对照工作区里的未提交和新增文件，不能仅凭分支名或提交号复用报告。改动后重新测，缺证据标待验证。共用迁移、锁文件、契约和构建目录的任务串行执行。角色配置表达分工，实际权限以运行环境为准。

## 先看业务结果

- 首轮 5 位独立顾问和 2 支小团队只验证新房渠道与买方服务。按 `#01–12、#14–22` 核对 21 项任务。外部协作单独选用，企业、集团、内网各自在启用前完成适用任务。批量与混沌演练列入放量前 P1，任何阶段出现实质的权限、事实、重复入账或外发错误都立即阻断。
- 从空库建盘到人工核验、选房、微信或企微反馈、两分钟复盘、跟进、预约。核对调价前发出的链接、已撤权录音、拒绝发送、弱网重连和次日重开。看首次有效接待、到访、修改秒数和每份可用结果成本。没有同口径实际数据不能声称收益最优。
- 个人空间没有经理协助，新增空间必须显式标记类型。团队负责人保留一线工作，公海客户只认领一次，组织升级立即撤旧权限。公司店长只看授权范围的客户，报销与用印不允许本人审批。集团仅汇总获授权范围。用相同业务号在两个组织验证权限、脱敏、缓存和历史记录。
- 支付与 AI 分开核账。核对增席月赠、轻任务停止、超额确认、重复通知、计量失败释放、跨月账期。盲评材料去重，业务评分隔离，按任务号合并。拦截题不进入字段分母。分场景比较错漏、拒用、编辑用时与成本。使用脱敏样本，严禁提交真实账单、盲评映射或密钥。

## 在仓库根目录执行

使用 Python 3.11+、uv、Node 24 或本机兼容的新版 Node、仓库指定的 pnpm、Chrome 与 Playwright。`PLAYWRIGHT_LIB` 可指向本机 Playwright 包路径。正式模块检查还使用 JDK 27 与 Maven。工作区安装以 `pnpm install --frozen-lockfile` 为准。已缓存依赖的环境可设 `UV_OFFLINE=1 MAVEN_OFFLINE=1`。

| 命令 | 验证或生成范围 |
|---|---|
| `bin/real-estate-pilot/check` | 默认核对原型、菜单、盲评、金额、CSV、内部链接和本地 Chrome 记录，结果输出到独立目录 |
| `bin/real-estate-pilot/check --write --pack` | 根据工作台显式岗位和 Markdown 生成对应页面和菜单，测试成功后写入 walk.json 和白名单 ZIP |
| `bin/real-estate-pilot/check --full` | 增加 Web 类型、业务回归、共享包、代码与样式检查、Web 和手机 H5 构建、移动端业务测试、房产与 AI 两个 Java 模块逐项计数、Mapper 扫描和全项目持久层边界 |
| `bin/real-estate-pilot/check --release` | 在完整检查上增加 21 项首轮任务状态、环境、结果与签认非空检查。此命令不部署 |
| `bin/with-jdk python3 bin/real-estate-pilot/native_mysql.py TenantIsolationTest` | 在专用临时实例跑原生 MySQL 回归，也可指定 `WorkspaceMySqlTest`、`RealEstateModuleIntegrationTest`、`RealEstateStudioMySqlTest`、`RealEstateInsightsMySqlTest`、`RealEstateUsageMySqlTest`、`RealEstateIntakeMySqlTest`、`RealEstateAdvisorMemoMySqlTest` 或 `RealEstateTeamProgressMySqlTest`。无结果、跳过、断言失败均阻断本次数据库验证 |
| `make verify` | 全仓工程验证，另按交付范围检查真实数据库、双租户、外部依赖、真机和回退 |

`output/real-estate-pilot/<UTC时间>/report.json` 记录受检源码指纹、版本、各阶段退出码和开始结束时间。对应日志与截图在同一目录。成功值为 0，非零或 blocked 都要逐项核实。报告中的指纹只覆盖脚本列出的源码，不能证明环境、生产配置、业务签认真实性或整仓没有其他改动。签认资格和原始证据需责任人核查。独立代理若不可用，明确记录未独立复核。禁止将关闭检查、豁免失败项、跳过脚本或零条用例记为通过。

数据库回归优先用仓库原始 Testcontainers 用例。无 Docker 且已安装本地 `mysql`、`mysqld` 和 Maven 离线依赖时，可分别执行上面的原生回归。脚本只在临时副本替换容器连接配置，校验测试体不变，并核对随机本机端口和专用数据目录。临时实例在结束时关闭。原生版本与 Docker 镜像版本分别记录，不能互相代签。

## 恢复与回退

评审包的真源是 `workspace.html`、`pilot-policy.js`、`backlog.csv`、`cases.js` 和同名 Markdown 文档。对比上次已验版，重新生成并核对差异，旧截图只供参考。正式能力异常时按任务暂停新入口或单个模型路由，保留用户草稿、任务号、审批和账本。转写热词可设 `saas.real-estate.asr.hotword-mode=off` 停用。回退需保持个人空间拒绝协助、已撤权和已确认账务的约束。不要回退其他人的工作。
