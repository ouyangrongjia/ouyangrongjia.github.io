---
author: "ouyangrongjia"
pubDatetime: 2026-12-16T20:15:00+08:00
title: "大模型应用实习准备（三）：Tool Calling 与 MCP 协议"
description: "拆解 Function Calling 完整交互闭环、Tool Schema 设计规范、海量工具动态路由、MCP 协议架构，以及工具超时、异常与幂等容错机制。"
tags: ["大模型应用", "Agent", "MCP", "Tool Calling", "面试"]
featured: false
draft: false
---

大模型本身只是一个文本生成器，既不能查数据库，也不能发请求或运行本地脚本。让模型具备操作外部世界的能力，靠的就是 **Tool Calling（函数调用）** 和 **MCP（Model Context Protocol）**。这一篇把一次工具调用从协议交互到异常容错彻底讲透。

[去做本模块专项测验](/exams/llm-app-exam.html?module=3)

<span id="q12"></span>

## 第 12 题　Function Calling 的完整交互闭环

### 核心原理

新手最容易误解的一点：**大模型从来不会自己执行代码。** 它只负责“提出调用建议”（返回函数名 + JSON 参数），真正负责鉴权、执行函数并把结果喂回模型的，是你的**应用程序（宿主）**。

完整的单次查询通常需要 **2 次模型请求 + 1 次本地执行**：

```text
用户         应用（宿主）                 大模型               外部工具/API
 │  提问      │                            │                     │
 ├──────────→│  问题 + 工具列表定义         │                     │
 │           ├───────────────────────────→│                     │
 │           │  返回 tool_call(name, args, call_id)             │
 │           │←───────────────────────────┤                     │
 │           │  校验参数与权限，执行本地函数                      │
 │           ├──────────────────────────────────────────────────→│
 │           │←──────────────────────────────────────────────────┤
 │           │  历史消息 + tool_result(call_id, output)          │
 │           ├───────────────────────────→│                     │
 │           │←───────────────────────────┤                     │
 │←──────────┤  整理后的最终自然语言回答     │                     │
```

如果模型判断一步不够（比如先查用户 ID 再查订单列表），第 2 次模型响应会继续返回新的 `tool_call`，应用程序循环执行，直到模型不再发起调用、直接输出文本答案（或触达最大步数上限）。

### 常见工程示例

以通用的工具循环伪代码为例：

```python
import json

def run_tool_loop(client, model, messages, tools, execute_tool, max_steps=5):
    for _ in range(max_steps):
        resp = client.chat.completions.create(
            model=model, messages=messages, tools=tools
        )
        msg = resp.choices[0].message
        messages.append(msg)

        if not msg.tool_calls:
            return msg.content

        for call in msg.tool_calls:
            result = execute_tool(call.function.name, call.function.arguments)
            messages.append({
                "role": "tool",
                "tool_call_id": call.id,
                "content": json.dumps(result, ensure_ascii=False),
            })
    raise RuntimeError("超出最大工具调用轮次")
```

### 工程高频踩坑点

1. **只处理 `tool_calls[0]` 忽略并行调用。** 用户问“同时查北京和上海今天天气”时，模型可能在一次响应里返回多个 `tool_call`，必须遍历全部调用并按各自的 `tool_call_id` 严格配对回传。
2. **漏传或破坏消息配对。** 把 `role: "tool"` 消息拼进去却忘了把上一条带 `tool_calls` 的 `assistant` 消息保留在历史里，绝大多数模型 API 会直接报 400 协议错误。

<details><summary>面试追问与参考思路</summary>

**追问 1：模型返回了 `tool_call_id`，它能拿来做业务防重（幂等）吗？**

不能。`tool_call_id` 只用于这一轮请求里匹配调用和结果；一旦网络超时模型重新生成，就会分配一个新 ID。有副作用的写接口（如下单、转账、提交任务）必须在业务层设计独立的幂等键（Idempotency Key）。

**追问 2：怎么确保模型没有假装调用工具、直接编造结果？**

核对本轮执行日志里是否真实存在对应的 `tool_call` 和 `tool` 返回记录。对必须查实时数据的固定场景，也可以通过参数（如 `tool_choice`）强制调用，或者直接由后端代码先查完再交给模型总结。

</details>

### 速记要点

> 模型只输出调用意图与参数，宿主应用负责校验、执行与结果回传。一次完整的工具查询通常经历两次模型调用，注意支持多工具并行调用和 `tool_call_id` 严格配对。

---

<span id="q13"></span>

## 第 13 题　Tool Schema 怎么写，才能少选错工具、少填错参数

### 核心原理

模型看不到你的函数源码，它挑选工具和填参数的全部依据就是**工具名（name）、描述（description）和参数 JSON Schema**。写得含糊，模型就会乱猜。

高质量 Tool Schema 的 4 条铁律：
1. **动词明确、边界互斥**：在 `description` 里不仅写“什么时候该用它”，还要明确写“什么时候**不要**用它”（比如只读查询 vs 写操作）。
2. **能枚举就别给自由字符串**：状态、类型、排序方式尽量用 `enum` 锁死，把字段单位（如 `ms` / `元` / `YYYY-MM-DD`）写进参数描述。
3. **隐藏系统级参数**：当前登录用户 `user_id`、租户 ID、数据库连接或本地根路径，应由后端从会话自动注入，**不要暴露给模型填写**，既省 Token 又防越权。
4. **控制工具粒度**：既不要把 20 个操作揉成一个万能 `run_command(cmd)`，也不要把一个简单查询拆成 10 个零碎步骤让模型来回折腾。

### 常见工程示例

```json
{
  "type": "function",
  "function": {
    "name": "query_order_status",
    "description": "按订单号查询订单物流与退款状态（纯只读）。若用户要求发起退款或修改地址，请勿调用此工具。",
    "strict": true,
    "parameters": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "order_id": {
          "type": "string",
          "description": "订单编号，例如 ORD-20261201-001"
        },
        "include_logistics": {
          "type": "boolean",
          "description": "是否包含详细物流轨迹，默认 false"
        }
      },
      "required": ["order_id", "include_logistics"]
    }
  }
}
```

### 工程高频踩坑点

1. **在描述里写默认值，却忘了程序里处理。** 模型看到“默认 false”仍可能漏传或传 `null`，后端必须对缺省和类型做防御性校验。
2. **多个工具描述长得太像。** 比如同时存在 `search_doc`、`query_knowledge`、`get_faq`，连人类都分不清区别，模型自然高频选错。合并重叠能力或明确划分职责边界。

<details><summary>面试追问与参考思路</summary>

**追问 1：为什么不把所有能力打包成一个通用 `execute_sql(sql)` 或 `run_shell(cmd)` 给模型？**

通用命令口表面灵活，实际丢掉了细粒度的类型校验、参数范围限制、权限控制和审计语义，也大幅提高了误操作和注入风险。除非明确是代码沙箱场景，常规业务应暴露意图清晰、参数受控的专用工具。

</details>

### 速记要点

> Tool Schema 是给模型看的接口文档：命名清晰、描述划清适用与排除边界、参数尽量枚举化、身份和敏感路径由后端自动注入。

---

<span id="q14"></span>

## 第 14 题　工具数量爆炸时（几十上百个）怎么办

### 核心原理

当一个企业级 Agent 对接了 CRM、工单、文档、日程、代码库等上百个工具时，把全部 Schema 一次性塞进 Prompt 会带来两个硬伤：
* **Token 成本暴涨**：100 个工具 × 每个 250 Token = 25,000 Token，每轮对话白白烧掉一大截上下文；
* **选错率飙升**：相似工具过多严重分散模型注意力。

工程上通常采用**“权限过滤 → 动态检索/分层路由 → 按需注入”**三步收敛：

```text
全量工具注册表（100+）
  → 1. 按当前用户角色、会话权限（如只读）硬过滤
  → 2. 根据用户意图路由到对应领域，或用向量/关键词检索 Top-K 候选工具
  → 3. 仅把少量核心常驻工具 + 命中的 Top-K 完整 Schema 注入本次请求
```

部分平台也提供原生的延迟加载（Tool Search / Deferred Loading）：初始只放工具名和一句极短摘要，模型搜索命中后再动态加载完整参数 Schema。

### 常见工程示例

一个办公助手接入了 80 个内部接口。用户问“帮我查一下 Q3 报销审批卡在谁那里了”：
1. 先按用户角色过滤掉管理员工具，剩下 45 个；
2. 用工具检索器（按名称+描述建索引）召回与“报销、审批”最相关的 Top 5 工具（如 `list_expense_claims`、`get_approval_flow` 等）；
3. 本轮只向模型注入这 5 个工具定义，上下文开销直降 90%，工具选择准确率反而更高。

### 工程高频踩坑点

1. **路由错了没有兜底重搜机制。** 第一层分类一旦把跨领域问题分错桶，模型手里压根没有正确工具，只能胡乱调用别的接口。可以保留一个“搜索更多工具”的元工具，或对模糊问题同时召回多个领域候选。
2. **排查时只看最终选对率，不拆分“召回率”和“选择率”。** 如果正确工具根本没进 Top-K 候选，怎么改模型 Prompt 都救不回来。

<details><summary>面试追问与参考思路</summary>

**追问 1：动态加载时，候选工具数量 Top-K 怎么定？**

拿真实业务问题集做扫描实验，画出 `K`（如 3、5、10、15）与**工具召回率、最终选对率、单轮 Token 消耗、延迟**的关系曲线。通常找召回率趋于饱和而误选率尚未明显抬升的拐点（常见在 5～12 个之间）。

</details>

### 速记要点

> 海量工具不能全量硬塞。先按权限硬过滤，再通过领域路由或语义检索动态加载 Top-K 候选，评测时把“工具是否被召回”和“召回后是否被选对”拆开看。

---

<span id="q15"></span>

## 第 15 题　MCP（Model Context Protocol）是什么，和 Function Calling 有何区别

### 核心原理

**Function Calling** 解决的是“模型怎样向你的代码表达调用意图”；而 **MCP（Model Context Protocol）** 解决的是“应用如何用一套统一标准对接五花八门的外部数据源和工具服务”。

没有 MCP 之前，假如有 M 个 AI 客户端（桌面助手、IDE 插件、Web Agent）和 N 个外部系统（GitHub、数据库、本地脚本），每对接一对就要重写一遍工具发现、鉴权和协议转换，复杂度是 `M × N`。有了 MCP 之后，每个工具只需写一次 **MCP Server**，任何支持 MCP 的客户端都能即插即用，复杂度降成 `M + N`（常被类比为 AI 应用的 USB-C 接口）。

MCP 采用三层角色架构：

| 角色 | 职责 | 常见形态 |
|---|---|---|
| **Host（宿主）** | 管理用户会话、模型调用、安全授权与多个 Client | IDE、桌面 AI 客户端、自研 Agent 后端 |
| **Client（客户端）** | 嵌在 Host 内，与单个 Server 维护一对一协议连接 | MCP SDK 客户端实例 |
| **Server（服务端）** | 对外暴露标准化的能力 | 本地进程（stdio）或远程服务（Streamable HTTP） |

MCP Server 可以暴露三类核心原语：**Tools**（模型可调用的动作）、**Resources**（可供读取的只读数据/文件）和 **Prompts**（可复用的提示词模板）。

### 常见工程示例

在一个完整链路里，Function Calling 和 MCP 是**上下游协作**关系：
1. Host 启动时，MCP Client 连接 MCP Server，通过 JSON-RPC 执行 `initialize` 握手，再调 `tools/list` 拿到工具清单和 `inputSchema`；
2. Host 过滤权限后，把这些工具转换成模型 API 所需的 Function Calling 定义传给大模型；
3. 模型输出 Function Calling 请求后，Host 通过 MCP Client 发出 `tools/call` 让 Server 执行，拿到结果再回传模型。

### 工程高频踩坑点

1. **在本地 stdio 模式的 MCP Server 里用 `print()` 打调试日志。** stdio 传输通道把标准输出 `stdout` 专用于 JSON-RPC 协议帧，往 `stdout` 打任何普通日志都会直接破坏 JSON 解析导致断连。调试日志必须统一写到 `stderr` 或日志文件。
2. **为了一两个内部脚本过度引入 MCP。** 如果工具只给单个脚本自用、不需要跨客户端复用或独立部署，直接本地注册函数最简单；等需要跨团队共享或对接多宿主时再封装 MCP Server。

<details><summary>面试追问与参考思路</summary>

**追问 1：用了 MCP 是不是就不用管安全鉴权了？**

恰恰相反。MCP 只是标准化了连接和发现协议，不会自动保证业务安全。本地 Server 要限制文件读写目录，远程 Server 要落实 OAuth / Token 鉴权与租户隔离，Host 端依然要对高风险工具做人工审批。

</details>

### 速记要点

> Function Calling 负责“模型提意图”，MCP 负责“宿主连工具”。两者串联工作，用标准化协议把 `M × N` 适配降为 `M + N`，stdio 模式下切忌用 `stdout` 打印普通日志。

---

<span id="q16"></span>

## 第 16 题　工具调用失败、超时与异常容错

### 核心原理

工具执行在真实生产环境里随时可能出岔子：参数越界、下游 API 限流、网络超时、外部进程崩溃。容错设计的核心是**把“错误分类”清晰地回传给系统与模型，而不是把一坨 Python Traceback 直接抛给用户或盲目死循环重试**。

常见错误要分清四类：

| 错误类型 | 示例 | 正确处理策略 |
|---|---|---|
| **参数校验错误** | 日期格式非法、枚举值不在列表内 | 返回清晰报错字段与合法范围，允许模型修正参数重试（限 1～2 次） |
| **瞬时故障** | 网络抖动、上游 429 限流、503 过载 | 应用层指数退避重试，达到上限后降级 |
| **业务失败 / 权限拒绝** | 余额不足、无权访问、查无此人 | **不要自动重试**，返回结构化业务码，由模型如实告知用户 |
| **超时或进程崩溃** | 外部计算超时、原生库段错误 | 子进程强隔离防带崩主服务；超时前先查任务状态，防重复提交 |

给模型返回结构化错误体效果远好于纯报错堆栈：

```json
{
  "ok": false,
  "error_type": "invalid_argument",
  "retryable": true,
  "message": "days 必须在 1 到 90 之间，当前传入 365",
  "hint": "请缩小查询天数或向用户确认时间范围"
}
```

### 常见工程示例

调用一个耗时的报表生成或后台任务接口时，客户端等了 30 秒触发 HTTP 超时——这**不代表后端没执行**。正确做法是异步化 + 幂等键：
1. 提交任务时带唯一 `request_id`，立即返回 `job_id`；
2. 客户端轮询或订阅任务状态；
3. 如果提交本身超时，用同一个 `request_id` 重试，服务端识别已存在任务后直接返回原 `job_id`，绝不重复建单。

### 工程高频踩坑点

1. **把所有非 200 / 非零退出码一律交给模型重试。** 权限不足或余额不够重试 10 遍还是失败，只会白烧 Token 和触发告警风暴。
2. **发生写操作失败后不回滚，留下半成品状态。** 涉及多步写入（如扣库存 + 建订单）的工具应由后端封装成事务或支持补偿回滚，不要指望模型靠对话自己把脏数据擦干净。

<details><summary>面试追问与参考思路</summary>

**追问 1：工具调用超时后，如果让 Agent 自动重试，怎么避免产生重复扣款或重复提交？**

靠三点：第一，区分只读工具和写工具，只读可安全重试，写工具禁止无条件自动重试；第二，所有写接口强制携带业务级幂等键（Idempotency Key）；第三，超时后先调查询接口确认原任务状态，确定未落地再发起补偿或请用户确认。

</details>

### 速记要点

> 异常容错先分类：参数错可引导模型修正，瞬时错做退避重试，业务/权限错直接如实汇报，超时先查状态防重。写操作必须依靠幂等键与事务保护。

---

[上一篇 · Prompt 与结构化输出](/posts/llm-app-02-prompt-structured-output/) · [系列总览](/posts/llm-app-series-index/) · [下一篇 · Agent 架构与记忆](/posts/llm-app-04-agent-architecture-memory/) · [在线专项测验](/exams/llm-app-exam.html?module=3)
