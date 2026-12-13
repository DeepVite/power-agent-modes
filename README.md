# power-agent-modes · 高能智能体模式

[English](./README.en.md) | **简体中文**

> 把 **`/boost`（红蓝对抗深挖）**、**`/swarm`（SQLite 共享看板群 + 实时 Web UI）**、**`/teamwork`（签合同的里程碑换帅工程部 + 四道审计铁闸）** 一次性装进 **Claude Code** 与 **Codex**（同时兼容 ZCode）。
> **零 `npm install` 外部依赖** —— 直接基于 Node.js `v22.5+` 内置 `node:sqlite` 与本机无头 CLI 构建，装入插件市场缓存即插即用。

---

## 为什么需要它？

主流终端 AI 编码助手（Claude Code、Codex 等）自带的子代理大多是「主会话派活 → 等返回 → 子会话销毁」的单层星型调用。遇到以下三类硬核场景时往往力不从心：

| 指令 | 通俗定位 | 专治场景 | 核心机制 |
| :--- | :--- | :--- | :--- |
| **`/boost`** | 红蓝攻关室（**深**） | 并发竞态、偶发死锁、复杂算法、紧耦合重构、深层根因追踪 | 初版实现 → **全新独立上下文 Challenger** 写边界用例找茬击穿并修复 → 主会话独立 Spot-check |
| **`/swarm`** | 拉工作群 + 专职经理（**广**） | 可按文件/模块拆开的并行开发或多线排查 | 主对话当专职经理不写业务码 + **SQLite 共享留言板** + `@mention` 反应式唤醒（**休眠 0 Token**、保留原会话记忆、支持中途热切模型）+ `@verifier` 独立验货 + **本地实时 Web 看板** |
| **`/teamwork`** | 签合同的工程部（**巨**） | 多里程碑重构、系统构建、严谨标准库评测 | Phase 1 访谈签合同 → 独立项目工区与**文件独占所有权回滚护栏** → **每过一个里程碑换全新经理会话**防长上下文退化 → **`Critic → Challenger → Auditor → Success Auditor` 四道只读铁闸**（支持 `development / demo / benchmark` 三档诚信模式） |

**额外杀手锏（跨工具异构混编）**：内置统一 `WorkerDriver` 同时封装了 `claude -p` 与 `codex exec`。默认跟随当前宿主运行；传 `crossVerify: true` 即可一键开启**「Claude 写 + Codex 审」或「Codex 写 + Claude 审」**的跨模型家族对抗，消除同源盲区。

---

## 环境要求

- **Node.js `>= 22.5.0`**（推荐 Node 24/25，使用内置 `node:sqlite`，无需编译任何 C++ 扩展）
- **Git `>= 2.30`**
- 已安装并完成认证的 **[Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code)**（`claude >= 2.1`）或 **[OpenAI Codex CLI](https://github.com/openai/codex)**（`codex >= 0.144`），装其一即可独立运行，双装可开启跨端异构审查。

---

## 快速安装

### 1. Claude Code 安装

```bash
# 方式 A：通过本地或 GitHub 市场安装
git clone https://github.com/DeepVite/power-agent-modes.git
cd power-agent-modes
claude plugin marketplace add ./
claude plugin install power-agent-modes@power-agent-modes

# 方式 B：单次会话免安装挂载体验
claude --plugin-dir ./plugins/power-agent-modes
```

### 2. Codex 安装

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
codex plugin marketplace add ./power-agent-modes
codex plugin add power-agent-modes@power-agent-modes
```

安装后在输入框敲 `/` 即可看到 `/boost`、`/swarm`、`/teamwork` 三个技能指令，后台自动挂载 `power-agent-modes` MCP 编排服务（共 12 个编排工具）。

---

## 使用示例

```text
# 1. 红蓝深挖偶发并发 Bug（可选开启跨 CLI 异构挑战）
/boost 排查并修复连接池高并发回收时的竞态死锁，补充压力测试并确保 npm test 通过（开启 crossVerify）

# 2. 多模块并行开发 + 实时网页看板监控
/swarm 给 src/routes/users.ts 和 src/routes/orders.ts 分别派独立工人补齐输入校验与单测，配一个 @verifier 跑完整测试套件

# 3. 签合同跑多里程碑项目（支持 benchmark 纯标准库零 Mock 严苛审计）
/teamwork 用纯标准库实现一个环形缓冲区与吞吐基准套件，采用 benchmark 诚信模式分两个里程碑推进
```

---

## 可选环境变量

所有凭据默认直接继承你本机 `claude` / `codex` 的现有登录态；若需覆盖模型或接入兼容网关（如 DeepSeek API），可通过环境变量注入（**切勿硬编码进代码**）：

| 环境变量 | 作用 |
| :--- | :--- |
| `PAM_DEFAULT_DRIVER` | 强制指定默认驱动（`claude` 或 `codex`），不设则自动识别当前宿主 |
| `PAM_FAST_MODEL` | 覆盖常规 `Worker` / `Explorer` 模型名 |
| `PAM_HEAVY_MODEL` | 覆盖 `Challenger` / `Verifier` / `Critic` / `Auditor` / `Orchestrator` 模型名 |
| `DEEPSEEK_API_KEY` | 设置后自动将子进程路由至 DeepSeek 官方端点（快模型默认 `deepseek-flash`，重模型默认 `deepseek-v4-pro`） |

---

## 目录结构

```text
power-agent-modes/
├── .claude-plugin/marketplace.json          # Claude Code 市场清单
├── .agents/plugins/marketplace.json         # Codex 市场清单
├── plugins/power-agent-modes/
│   ├── .claude-plugin/plugin.json           # Claude 插件清单
│   ├── .codex-plugin/plugin.json            # Codex 插件清单（含自定位 MCP 启动器与 UI 元数据）
│   ├── .zcode-plugin/plugin.json            # ZCode 兼容清单
│   ├── .mcp.json                            # MCP 服务声明
│   ├── skills/{boost,swarm,teamwork}/       # 扁平一层跨端兼容斜杠技能
│   ├── agents/pam-{critic,challenger,auditor}.md
│   ├── hooks/{hooks.json,stop-guard.mjs}    # Swarm 活跃工人防提前退出守卫
│   └── server/                              # 零依赖 Node + node:sqlite 编排内核与实时 Web 看板
└── tests/                                   # 规范校验、单元自检与双 CLI 真机 E2E 测试
```

## 本地校验与测试

```bash
# 运行静态规范校验、脱敏检查、MCP 双帧握手与核心状态机单元测试
node tests/validate-all.mjs

# 运行 Claude + Codex 双 CLI 真机端到端集成测试
node tests/e2e-live-clis.mjs
```

## License

[MIT](./LICENSE) © DeepVite
