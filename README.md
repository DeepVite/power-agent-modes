# power-agent-modes · 高能智能体模式

[English](./README.en.md) | **简体中文**

> 把 **`/swarm`**（蜂群 2.0 并行协作）、**`/boost`**（红蓝对抗深挖）、**`/teamwork`**（签合同多里程碑工程）、**`/workflow`**（批量扇出流水线与强 Schema 聚合）、**`/learn`**（纠偏与排障规则蒸馏沉淀）、**`/one-bot`**（人本注意力单窗聚焦与 `session-memory.md` 共享账本）以及 **`/swarm-it`**（高算力异构多代理蜂群冲刺 + 自动挂载 `/one-bot` 护盾）七大高能模式封装为了**零 MCP、原生子智能体优先**的通用 **Agent Plugin**，让 **Claude Code**、**Codex**、**ZCode**、**Google Antigravity** 等支持 Agent Plugin / Skill 的 Coding Harness 都能一键安装调用。
>
> **默认用宿主原生子智能体 · 零 MCP 常驻进程 · 单包双模自适应**：零外部依赖即可跑 **Lite 模式**；装有 **Node.js (18+)** 则自动解锁 **`scripts/pam.mjs` Pro CLI 工具箱**（独立极简实时网页看板：黑夜/白天模式 + 中文词表 + 矩阵/蜂巢/环状视图、Git Worktree 隔离、SHA-256 越界回滚、`benchmark` 静态反作弊扫描，以及按需命令行调用外部异构 CLI）。

---

## 核心设计原则

1. **默认永远调度当前 Harness 自带的原生子智能体（含休眠零消耗唤醒续聊）**：在 ZCode 里用 `Agent` + `SendMessage`，在 Claude Code 里用 `Agent`/`Task` + `resume`，在 Codex 里用 `spawn_agent` + `send_input`——100% 复用宿主当前的模型、API 凭据、工具集与并发 UI，**无需额外登录外部 CLI**，完成后进入 0 Token `waiting` 休眠态，需要返工时原地按 `agentId` 唤醒续聊。
2. **彻底零 MCP Server（零常驻握手、零每轮工具 Schema Token 税、零 30s 超时坑）**：协作账本、独立实时网页看板与安全护栏全部收口为按需短命令 `node scripts/pam.mjs <cmd>`（用完即退，`<50ms` 返回；独立网页看板后台运行，主会话关了也能继续看，蜂群完成后无访问满 30 分钟自动休眠退出，`board start` 随时秒开）。
3. **外部异构 CLI（`claude` / `codex`）为显式可选能力**：只有当你明确要求跨工具异构挑刺或指定外部 CLI 时，才直接通过命令行调用 `node scripts/pam.mjs cross-run --driver codex|claude`。

---

## 七大高能模式

| 模式指令 | 通俗定位 | 专治场景 | 核心做法 |
| :--- | :--- | :--- | :--- |
| **`/swarm`** | 拉工作群 + 专职经理（**广**） | 可按文件/模块拆开的并行开发或多线排查 | 主对话当专职经理不写业务码 + **宿主原生并发子智能体与 0 Token 休眠续聊** + **纯文件共享看板（`posts/*.md` + `board-summary.csv`）** + **0 Token 僵局哨兵（`swarm doctor`）** + **频道分区（`#area` / `@#area`）与分片组（`worker-1..k` / `@worker`）** + **门铃原则与 `#seq` 序号直引** + `@verifier` 独立验货 + **独立实时极简 Web 看板（叙事官总览 + UI 变化胶片 + 黑夜/白天 + `@后端(@backend)` 中文词表 + 矩阵/蜂巢/环状拓扑回放）** |
| **`/boost`** | 红蓝攻关室（**深**） | 并发竞态、偶发死锁、复杂算法、紧耦合重构、深层根因追踪 | 原生 DeepCoder 子智能体初版实现 → **全新隔离上下文原生 Challenger 子智能体**写边界用例找茬击穿并修复 → 主会话独立 Spot-check（可显式指定外部 CLI 跨工具挑刺） |
| **`/teamwork`** | 签合同的工程部（**巨**） | 多里程碑重构、系统构建、严谨标准库评测 | Phase 1 访谈签合同 → **每过一个里程碑换全新原生子智能体**防上下文退化 → **SHA-256 文件独占所有权越界自动回滚** → **`Critic → Challenger → Auditor → SuccessAuditor` 四道只读铁闸**（支持 `development / demo / benchmark` 三档诚信扫描与 Excel CSV 进度表） |
| **`/workflow`** | 批量扇出流水线（**批**） | 10–50 个文件/接口/PR/Bug 批量审计、并行映射归约或分阶段流水线 | 复刻 Antigravity `run_workflow`：`parallel` 分波并发或 `pipeline` 串行派发原生子智能体 + **内置零依赖 JSON Schema 强校验**（缺字段/错类型立刻拒收重试）+ 自动汇总生成 `report.md`、`results.json` 与 Excel 直开 `results-summary.csv`（可选显式外部 CLI 批跑） |
| **`/learn`** | 经验蒸馏官（**记**） | 用户纠偏、环境排障踩坑后，把教训固化到项目规则中让后续会话自动生效 | 自动探测 `AGENTS.md` / `CLAUDE.md` / `project-memory/MEMORY.md` / 本地 Skill → 关键词冲突查重防自相矛盾 → 用户确认后幂等写入 `<!-- pam-learn:slug -->` 标记块 + `.power-agent-modes/lessons/lessons-log.csv` 审计台账 |
| **`/one-bot`** | 单窗注意力护盾（**静**） | 切多窗口易晕、长任务丢进度、一次被扔 10 个问题导致认知过载 | **人本注意力优先**：单主窗每轮只给 **1–2 个结论或拍板选项**（聊完一个再推下一个）+ 项目根增量维护 **`session-memory.md`**（只记结论/队列/决策与文件链接，绝不覆盖历史或倾倒代码）+ 与多代理联用时充当**降噪漏斗**，后台消息与返工静默消化，只端“熟菜” |
| **`/swarm-it`** | 高算力异构蜂群冲刺（**猛**） | 愿意用大算力 Token 换极致研发速度、多条需求并行冲刺并闭环验收 | 显式高算力冲刺契约 + **严格文件独占防冲突** + **标准异构模型分工矩阵**（强推理模型做项目经理/设计/穷举测试集、两套跨厂推理模型并行 Code Review、高吞吐编码模型并行编码修 Bug、真浏览器模型实测找茬直连编码修复）+ **双引擎自动适配**（Antigravity 直连原生 `/swarm`，Claude Code/Codex/ZCode 直连同包 `/swarm`）+ **启动即自动挂载 `/one-bot`** |

### 黄金搭档：`/swarm-it` × `/one-bot`

- **算力归机器，冷静归人类**：后台可以 5–10 个角色同时冲刺（架构设计、并行模块编码、双跨厂模型并行 Review、真浏览器端到端找茬与修复），但用户始终只面对**一个清爽的主窗口**，每轮只看 **1–2 件已验好或需要拍板的事**。
- **跨端无缝自适应**：在 **Google Antigravity** 里自动挂接原生 `/swarm`（0 Token 休眠与原生看板）；在 **Claude Code / Codex / ZCode** 里自动挂接本插件同包 `/swarm`（宿主原生子智能体 + `scripts/pam.mjs` 实时网页看板 / Git Worktree）。
- **独立也顺手**：日常单代理长对话直接用 `/one-bot` 同样能稳住上下文和注意力，随时打开 `session-memory.md` 一眼看清进展与队列。

---

## 单包双模自适应（Lite 零依赖 vs Pro CLI 增强）

安装同一个 `power-agent-modes` 插件，运行时自动按环境切换，**两档共用完全相同的本地纯文件 + CSV 账本格式**：

| 维度 | Lite 零依赖纯文件档（无 Node 自动回退） | Pro CLI 增强档（检测到 `Node >= 18` 自动启用 `scripts/pam.mjs`） |
| :--- | :--- | :--- |
| **外部环境要求** | **0 外部依赖**（无需 Node.js、无需 MCP、无需数据库） | **仅需 `Node >= 18.0`**（零 `npm` 三方包、零 MCP Server、零 SQLite） |
| **执行主体** | **当前 Harness 原生子智能体**（支持 0 Token 休眠与按 `agentId` 唤醒续聊） | **当前 Harness 原生子智能体**（同左 + 可选 `cross-run` 显式调用外部 `claude`/`codex` CLI 并 `--resume` 续聊） |
| **磁盘存储格式** | `members/*.json` + `posts/0001-*.md` + `board-summary.csv` | **完全相同的纯文件 + Excel 直开 UTF-8 BOM CSV 账本**（内核级 `wx` 并发原子取号） |
| **实时可视化看板** | 直接点开文件夹阅读 `.md` 或用 Excel 打开 `.csv` | **独立极简实时网页看板**：0 Token 僵局哨兵告警、叙事官总览（目标 / 待拍板 / 业务主题线 / **UI 截图变化胶片**）、频道筛选与 `#seq` 点击跳转、黑夜/白天双主题、可定制中文词表、**矩阵 / 蜂巢 / 环状拓扑回放** + 一键导出 CSV |
| **安全铁闸** | 靠独立审计子代理核验 `git diff` 与测试输出 | **SHA-256 字节级越界修改 1ms 自动还原** + Git Worktree 隔离 + `benchmark` 纯标准库静态反作弊扫描 |

---

## 快速安装

### 1. ZCode

```bash
# 命令行一键安装（也可在 ZCode 客户端 Plugin Marketplace 点 + 添加本仓库目录或 GitHub 地址）
git clone https://github.com/DeepVite/power-agent-modes.git
zcode plugins marketplace add ./power-agent-modes
zcode plugins install power-agent-modes@power-agent-modes
```

### 2. Claude Code

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
cd power-agent-modes
claude plugin marketplace add ./
claude plugin install power-agent-modes@power-agent-modes

# 或单次会话免安装挂载体验
claude --plugin-dir ./plugins/power-agent-modes
```

### 3. Codex

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
codex plugin marketplace add ./power-agent-modes
codex plugin add power-agent-modes@power-agent-modes
```

### 4. 其他兼容 Agent Skill / Plugin 的 Harness

直接加载 `plugins/power-agent-modes/`（或将 `skills/{boost,learn,one-bot,swarm,swarm-it,teamwork,workflow}` 放入全局 skills 目录；保留同级 `scripts/` 即自动解锁 Pro 看板、Schema 校验与护栏）。

---

## 纯文件与 CSV 账本目录示例

无需任何数据库或常驻 MCP，每条帖子与里程碑结论均可直接阅读或用 Excel 打开：

```text
.power-agent-modes/swarms/swarm-xxx/
├── meta.json                    # 看板标题、频道定义、自定义词表、状态与独立 Web 看板地址
├── view.json                    # 可选叙事官总览（目标、业务主题线、待关注决策、UI 胶片索引）
├── board-server.json            # 独立后台看板进程 PID 与端口（空闲 30 分钟自动退出，board stop 即停）
├── reel/                        # 可选 UI 变化胶片截图帧（0001-baseline.png 等）
├── members/                     # 一人一个独立状态文件（含 native session_id、channels、group）
│   ├── coordinator.json
│   ├── backend.json
│   └── verifier.json
├── posts/                       # 内核级 wx 排他原子取号，一帖一个可读 Markdown（含 channel 与 #seq refs）
│   ├── 0001-coordinator.md
│   ├── 0002-backend.md
│   └── 0003-verifier.md
└── board-summary.csv            # UTF-8 BOM 汇总表（Windows Excel 双击直开不乱码、不串列）
```

---

## 使用示例

```text
# 1. 多模块并行开发 + 原生子智能体 + 实时极简网页看板（广）
/swarm 给 src/routes/users.ts 和 src/routes/orders.ts 分别派独立子智能体补齐输入校验与单测，配一个 @verifier 跑完整测试套件

# 2. 红蓝对抗深挖偶发并发 Bug（深，如需外部 CLI 挑刺可显式说明“用 codex 当 Challenger”）
/boost 排查并修复连接池高并发回收时的竞态死锁，补充压力测试并确保 npm test 通过

# 3. 签合同跑多里程碑项目（巨，含 SHA-256 越界回滚与 benchmark 静态反作弊）
/teamwork 用纯标准库实现一个环形缓冲区与吞吐基准套件，采用 benchmark 诚信模式分两个里程碑推进

# 4. 代码级批量扇出扫描 + JSON Schema 校验聚合（批）
/workflow 对 src/routes/ 下所有接口文件并行做鉴权与边界风险扫描，每条输出严格 JSON 并汇总成 report.md 与 Excel CSV

# 5. 把刚踩过的坑蒸馏沉淀进项目规范（记）
/learn 把刚才排查出的 PowerShell 5.1 命令串联坑与解决办法写入 AGENTS.md，先查重再落盘

# 6. 单主窗防认知过载 + 增量共享进度账本（静，可独立使用）
/one-bot 在项目根目录建立 session-memory.md，把这周要做的 5 个需求排进队列，每轮只和我确认 1–2 个决策

# 7. 高算力多角色异构并行冲刺 + 自动挂载 /one-bot 保护注意力（猛）
/swarm-it 开启全速并行冲刺：并行推进订单/库存模块、顶部调试 Bar 与用户指令库分离、穷举测试集和双工语音调研；启用双跨厂模型 Code Review 与真浏览器闭环测试，按 /one-bot 每次只向我交付 1–2 件已验好的成果
```

## 本地校验与测试

```bash
# 零 MCP/零 SQLite 断言、25 并发原子发帖压测、独立实时看板启停、词表/矩阵视图、SHA-256 回滚与 Teamwork 门禁测试（Node 18+）
node tests/validate-all.mjs

# 可选：多宿主清单挂载与显式 cross-run 外部 CLI 测试
node tests/e2e-live-clis.mjs
```

## License

[MIT](./LICENSE) © DeepVite
