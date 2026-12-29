# power-agent-modes · 智能体增强模式

[English](./README.en.md) | **简体中文**

把 **Google Antigravity** 的多智能体协作玩法，打包成一个通用 **Agent Plugin**。装完以后，在 **Claude Code**、**Codex**、**ZCode**、**Antigravity** 里都能直接调用下面 **7 个模式**：

- **`/swarm`**：多开几个 Agent 分头干活，带一个网页看板看进度
- **`/boost`**：先写代码，再换一个 Agent 专门挑错，修完再检查
- **`/teamwork`**：大任务分阶段做，先定好计划和验收标准，每阶段换新 Agent 接着做
- **`/workflow`**：批量处理一堆文件或任务，按固定格式输出并汇总
- **`/learn`**：把踩过的坑和纠偏记到项目规则文件里，下次对话自动生效
- **`/one-bot`**：一次只在一个窗口聊，每轮只看 1~2 件事，顺便在 `session-memory.md` 里记进度
- **`/swarm-it`**：同时多开几个 Agent 全速干活（花更多额度换速度），并默认按 `/one-bot` 的方式汇报

---

## 设计特点

- **优先用工具自带的子 Agent**：在 Claude Code、Codex、ZCode 里直接调用各自的内置子 Agent，沿用你现有的模型、账号和权限，不用另外登录别的工具。任务完成后子 Agent 会停在待命状态，需要返工再继续叫它。
- **不装 MCP、不用数据库、不用 `npm install`**：所有记录都是普通 `.md`、`.json` 和 Excel 能直接打开的 `.csv` 文件。需要工具脚本时直接运行 `node scripts/pam.mjs`，用完就退出，不会常驻占后台，也不会每轮多占一堆 Token。
- **双模式（自动切换）**：没装 Node.js 也能用纯文件版；装了 **Node.js 18+** 会自动启用 `scripts/pam.mjs`，多出本地网页看板、Git worktree 分支隔离、误改文件自动还原等能力。
- **外部 CLI 按需调用**：只有你明确要求时，才会通过命令行调用外部的 `claude` 或 `codex` CLI 帮忙交叉检查（`node scripts/pam.mjs cross-run --driver codex|claude`）。

---

## 7 个模式分别干什么

| 指令 | 适合什么时候用 | 怎么工作 |
| :--- | :--- | :--- |
| **`/swarm`** | 可以按文件或模块拆开的并行开发、多线排查 | 主对话只负责分工和验收，不直接改业务代码；各个子 Agent 分头干活、通过本地文件看板沟通；最后由独立检查 Agent 跑测试。装了 Node.js 后会附带本地网页看板（支持暗色/亮色切换、中英文角色名对照、总览/消息/成员/关系图、卡住提醒、频道筛选和截图记录）。 |
| **`/boost`** | 难查的并发 Bug、复杂算法、容易写错的改动 | 先由一个子 Agent 实现或定位，再另开一个全新的子 Agent 专门写边界测试挑错、修好，最后主对话抽查结果。 |
| **`/teamwork`** | 周期长、步骤多的重构或完整功能 | 先和用户确认需求与验收标准，再拆成多个阶段；每到新阶段就换一个新的子 Agent，避免对话太长质量下降；检查是否误改了不该改的文件；最后按固定顺序做多轮独立审查。 |
| **`/workflow`** | 要对 10~50 个文件、接口、PR 或 Bug 做同样的检查 | 按批次并行或按顺序跑完所有条目，检查每条输出是否符合约定的 JSON 格式（不合格就重试），最后自动汇总成 `report.md`、`results.json` 和 `results-summary.csv`。 |
| **`/learn`** | 刚踩完一个坑，或者刚纠正了 Agent 的做法 | 自动找出项目里的规则文件（`AGENTS.md`、`CLAUDE.md`、`project-memory/MEMORY.md` 或本地 Skill），先检查有没有重复或冲突，你确认后再写入，同时记到 `.power-agent-modes/lessons/lessons-log.csv`。 |
| **`/one-bot`** | 不想开一堆窗口、不想一次被扔 10 个问题 | 每一轮只给你 1~2 个已完成的结果或需要拍板的问题，其余事项先记在项目根目录的 `session-memory.md` 里排队。可单独使用，也可以配合 `/swarm-it`、`/swarm` 使用，把后台来回讨论挡在外面。 |
| **`/swarm-it`** | 额度充足、想用更多算力换更快完成速度 | 同时开多个角色并行推进（比如设计、写代码、双模型代码审查、浏览器实测），每人只改自己负责的文件避免冲突，并自动开启 `/one-bot` 控制汇报频率。在 Antigravity 里调用原生 `/swarm`，在 Claude Code / Codex / ZCode 里调用本插件自带的 `/swarm`。 |

---

## 纯文件版 vs Node.js 版对比

两版用的是同一套本地文件和 CSV，不需要数据库。

| 对比项 | 没装 Node.js（纯文件版） | 装了 Node.js 18+（增强版） |
| :--- | :--- | :--- |
| **需要装什么** | 什么都不用装 | 只要 Node.js 18+（不用 `npm install`、不用 MCP、不用 SQLite） |
| **运行方式** | 工具自带的子 Agent | 工具自带的子 Agent（需要时也可手动调用外部 `claude`/`codex` CLI） |
| **记录文件** | `members/*.json` + `posts/0001-*.md` + `board-summary.csv` | 一样的文件（并发发消息时不会撞号） |
| **查看进度** | 直接看 `.md` 或用 Excel 打开 `.csv` | 本地网页看板：总览、消息流、成员状态、关系图、卡住提醒、导出 CSV（任务结束后闲置 30 分钟自动退出） |
| **改动检查** | 靠独立 Agent 看 `git diff` 和测试输出 | 自动检查是否改了不该改的文件并还原，支持 Git worktree 隔离 |

---

## 安装方法

### ZCode

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
zcode plugins marketplace add ./power-agent-modes
zcode plugins install power-agent-modes@power-agent-modes
```

### Claude Code

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
cd power-agent-modes
claude plugin marketplace add ./
claude plugin install power-agent-modes@power-agent-modes

# 只想临时试用，也可以不安装直接加载：
claude --plugin-dir ./plugins/power-agent-modes
```

### Codex

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
codex plugin marketplace add ./power-agent-modes
codex plugin add power-agent-modes@power-agent-modes
```

### 其他支持 Skill / Plugin 的工具

直接加载 `plugins/power-agent-modes/` 目录；如果工具只支持 Skill，就把 `skills/{boost,learn,one-bot,swarm,swarm-it,teamwork,workflow}` 放进你的 skills 目录。同级保留 `scripts/` 文件夹就会自动启用增强版功能。

---

## 协作记录长什么样

```text
.power-agent-modes/swarms/swarm-xxx/
├── meta.json             # 标题、频道、角色中文名、状态和看板地址
├── view.json             # 总览信息（可选：目标、待决定事项、截图索引）
├── board-server.json     # 看板进程 PID 和端口（闲置自动退出）
├── reel/                 # 界面截图记录（可选）
├── members/              # 每个 Agent 一个状态文件（含会话 ID、负责频道）
│   ├── coordinator.json
│   ├── backend.json
│   └── verifier.json
├── posts/                # 一条发言一个 Markdown 文件，可直接打开看
│   ├── 0001-coordinator.md
│   ├── 0002-backend.md
│   └── 0003-verifier.md
└── board-summary.csv     # Excel 可直接打开的汇总表（UTF-8 BOM，中文不乱码）
```

---

## 使用示例

```text
# 1. 多模块分头做
/swarm 给 src/routes/users.ts 和 src/routes/orders.ts 分别派子 Agent 补上输入校验和单元测试，再配一个 @verifier 跑完整测试

# 2. 查难修的 Bug（需要用外部 codex 帮忙审查时直说即可）
/boost 排查并修复连接池高并发回收时的死锁，补上压力测试并确保 npm test 通过

# 3. 大任务分阶段推进
/teamwork 用纯标准库写一个环形缓冲区和性能基准测试，按 benchmark 模式分两个阶段做

# 4. 批量检查一堆文件
/workflow 对 src/routes/ 下所有接口文件做权限和边界检查，每条按 JSON 输出，最后汇总成 report.md 和 CSV

# 5. 把刚踩的坑记到项目规则里
/learn 把刚才遇到的 PowerShell 5.1 命令连接坑记到 AGENTS.md，先查重再写入

# 6. 单窗口管进度（可单独用）
/one-bot 在项目根目录建一个 session-memory.md，把这周要做的 5 件事排进去，每轮只和我确认 1~2 件事

# 7. 多开 Agent 一起冲刺，同时只看重点
/swarm-it 同时推进订单模块、库存模块、测试集补充和代码审查；默认按 /one-bot 规则，每轮只汇报 1~2 件已经验证好的结果
```

---

## 本地测试

```bash
# 核心检查：零 MCP/零 SQLite、并发发消息、网页看板启停、文件改动检查、7 个模式清单校验
node tests/validate-all.mjs

# 可选：Claude / Codex 插件校验与外部 CLI 测试
node tests/e2e-live-clis.mjs
```

## License

[MIT](./LICENSE) © DeepVite
