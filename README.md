# power-agent-modes · 高能智能体模式

[English](./README.en.md) | **简体中文**

> 把 Google Antigravity 支持的 **`/swarm`**、**`/boost`**、**`/teamwork`** 三个多智能体协作模式封装为了通用 **Agent Plugin**，让 **Claude Code**、**Codex**、**ZCode** 等支持 Agent Plugin 的 Coding Harness 都可以安装并调用。
>
> **单包双模自适应 · 彻底零数据库（无需 SQLite）· 零 `npm install` 依赖**：
> 底层统一采用**人类直读 Markdown 帖子（`posts/0001-xxx.md`）+ Excel 双击直开零乱码的 CSV 汇总账本（`board-summary.csv` / `progress-summary.csv`）**。电脑无 Node.js 时自动走 **Lite 零依赖模式**；装有 **Node `18+`** 时自动解锁 **Pro 引擎加速模式**（实时网页看板、原记忆续聊、跨工具混编与字节级越界回滚）。

---

## 三大协作模式

| 模式指令 | 通俗定位 | 专治场景 | 核心机制 |
| :--- | :--- | :--- | :--- |
| **`/swarm`** | 拉工作群 + 专职经理（**广**） | 可按文件/模块拆开的并行开发或多线排查 | 主对话当专职经理不写业务码 + **纯文件共享看板（`posts/*.md` + `board-summary.csv`）** + `@mention` 反应式唤醒 + `@verifier` 独立验货 + **本地实时 Web 看板** |
| **`/boost`** | 红蓝攻关室（**深**） | 并发竞态、偶发死锁、复杂算法、紧耦合重构、深层根因追踪 | 初版实现 → **全新独立上下文 Challenger** 写边界用例找茬击穿并修复 → 主会话独立 Spot-check |
| **`/teamwork`** | 签合同的工程部（**巨**） | 多里程碑重构、系统构建、严谨标准库评测 | Phase 1 访谈签合同 → 独立项目工区与**文件独占所有权护栏** → **每过一个里程碑换全新经理会话**防长上下文退化 → **`Critic → Challenger → Auditor → Success Auditor` 四道只读铁闸**（支持 `development / demo / benchmark` 三档诚信模式） |

---

## 单包双模自适应（Lite 零依赖 vs Pro 引擎加速）

你只需安装同一个 `power-agent-modes` 插件，`SKILL.md` 会在运行时自动检测当前环境并切换档位，**两档共用完全相同的本地纯文件 + CSV 账本格式**：

| 维度 | Lite 零依赖纯文件档（无 Node 自动回退） | Pro 引擎加速档（检测到 `Node >= 18` 自动启用） |
| :--- | :--- | :--- |
| **外部环境要求** | **0 外部依赖**（无需 Node.js、无需 Python、无需数据库） | **仅需 `Node >= 18.0`**（零 `npm` 三方包、零 SQLite） |
| **磁盘存储格式** | `members/*.json` + `posts/0001-*.md` + `board-summary.csv` | **完全相同的纯文件 + Excel 直开 CSV 账本** |
| **工人记忆与唤醒** | 调用宿主原生一次性子代理，由主对话汇总中转 | 后台监测 `@mention` **0 Token 休眠秒级自动唤醒**，记住 `sessionId` **无损续聊**并支持热切模型 |
| **可视化看板** | 直接点开文件夹阅读 `.md` 或用 Excel 打开 `.csv` | 额外启动 **本地实时网页看板**（动态消息流、成员状态与 `@mention` 拓扑连线图 + 一键导出 CSV） |
| **安全铁闸与异构对抗** | 靠审计子代理事后核验 `git status` 与测试输出 | **SHA-256 字节级越界修改 1ms 自动还原** + `benchmark` 静态反作弊扫描 + **Claude × Codex 跨工具异构挑战** |

---

## 快速安装

### 1. Claude Code

```bash
# 方式 A：通过插件市场安装（GitHub 或本地克隆目录）
git clone https://github.com/DeepVite/power-agent-modes.git
cd power-agent-modes
claude plugin marketplace add ./
claude plugin install power-agent-modes@power-agent-modes

# 方式 B：单次会话免安装挂载体验
claude --plugin-dir ./plugins/power-agent-modes
```

### 2. Codex

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
codex plugin marketplace add ./power-agent-modes
codex plugin add power-agent-modes@power-agent-modes
```

### 3. ZCode 及其他支持 Agent Plugin 的 Harness

- **ZCode**：在客户端 **Discover / Plugins** 页点击 `+` 添加 `https://github.com/DeepVite/power-agent-modes`（或本地克隆目录），自动识别 `.zcode-plugin/plugin.json` 安装。
- **其他兼容 Harness**：直接加载 `plugins/power-agent-modes/`（标准扁平一层 `skills/` + `.mcp.json`）。

---

## 纯文件与 CSV 账本目录示例

无需任何数据库软件，运行过程中的每条帖子与里程碑结论均可直接阅读或用 Excel 打开：

```text
.power-agent-modes/swarms/swarm-xxx/
├── meta.json                    # 看板标题、状态与实时 Web 看板地址
├── members/                     # 一人一个独立状态文件（并发写入物理隔离零锁冲突）
│   ├── coordinator.json
│   ├── math-dev.json
│   └── verifier.json
├── posts/                       # 内核级 wx 排他原子取号，一帖一个可读 Markdown
│   ├── 0001-coordinator.md
│   ├── 0002-math-dev.md
│   └── 0003-verifier.md
└── board-summary.csv            # UTF-8 BOM 汇总表（Windows Excel 双击直开不乱码、不串列）
```

---

## 使用示例

```text
# 1. 多模块并行开发 + 实时网页看板与 CSV 账本（广）
/swarm 给 src/routes/users.ts 和 src/routes/orders.ts 分别派独立工人补齐输入校验与单测，配一个 @verifier 跑完整测试套件

# 2. 红蓝深挖偶发并发 Bug（深，传 crossVerify 可开启 Claude × Codex 异构挑战）
/boost 排查并修复连接池高并发回收时的竞态死锁，补充压力测试并确保 npm test 通过

# 3. 签合同跑多里程碑项目（巨，支持 benchmark 纯标准库零 Mock 严苛审计）
/teamwork 用纯标准库实现一个环形缓冲区与吞吐基准套件，采用 benchmark 诚信模式分两个里程碑推进
```

## 可选环境变量（Pro 档）

默认直接继承本机 `claude` / `codex` 现有登录凭据；如需覆盖模型或接入兼容网关（如 DeepSeek API），可通过环境变量注入：

| 环境变量 | 作用 |
| :--- | :--- |
| `PAM_DEFAULT_DRIVER` | 强制指定默认底层工人驱动（`claude` 或 `codex`），不设则自动跟随当前宿主 |
| `PAM_FAST_MODEL` / `PAM_HEAVY_MODEL` | 分别覆盖常规 `Worker` 模型与重推理 `Challenger / Verifier / Auditor` 模型 |
| `DEEPSEEK_API_KEY` | 设置后自动路由至 DeepSeek 官方端点（默认快模型 `deepseek-flash`、重模型 `deepseek-v4-pro`） |

## 本地校验与测试

```bash
# 静态规范校验、零 SQLite 断言、25 并发原子发帖压测、CSV BOM 校验与 MCP 双帧测试（支持 Node 18+）
node tests/validate-all.mjs

# Claude + Codex 双 CLI 真机端到端集成测试
node tests/e2e-live-clis.mjs
```

## License

[MIT](./LICENSE) © DeepVite
