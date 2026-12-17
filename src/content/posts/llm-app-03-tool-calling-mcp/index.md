---
author: "ouyangrongjia"
pubDatetime: 2026-12-16T20:15:00+08:00
title: "大模型应用实习准备（三）：用 Tool Calling 和 MCP 接入几何引擎"
description: "从读一次 STL 重建报告开始，拆解函数调用协议、参数约束、动态工具发现、MCP 连接与原生几何进程的异常恢复。"
tags: ["大模型应用", "Agent", "MCP", "Tool Calling", "CAD逆向"]
featured: false
draft: false
---

一个 STL 转 STEP 的任务退出码为 1，输出目录里却有 STEP、评估报告和三张图。这时应该让模型重试，还是先把报告读出来？答案取决于应用能不能把“调用失败”和“验收未通过”分清楚。

本篇从一次只读调用讲到耗时重建。读完应该能够画出完整的消息往返过程，写清工具的参数边界，在原生进程异常时保住已有证据。下文的 Python 入口和报告字段来自几何项目，模型可见的工具名、任务编号与调度接口是封装方案。

[去做本模块专项测验](/exams/llm-app-exam.html?module=3)

<span id="q12"></span>

## 第 12 题　一次 Function Calling 到底往返几次

### 核心原理

可以把函数调用理解成一张需要签收的工单。应用先告诉模型有哪些函数可用，模型返回函数名和参数。应用审核工单、执行函数，把执行结果按工单号送回模型。模型拿到结果后可以继续请求别的工具，也可以回答用户。

~~~text
用户         应用                   模型                 几何工具
 │  问题      │                       │                     │
 ├──────────→│  问题 + 工具定义       │                     │
 │           ├──────────────────────→│                     │
 │           │  函数名、参数、调用 ID  │                     │
 │           │←──────────────────────┤                     │
 │           │  校验身份与参数，调用已注册函数               │
 │           ├────────────────────────────────────────────→│
 │           │←────────────────────────────────────────────┤
 │           │  调用记录 + 对应工具结果 │                     │
 │           ├──────────────────────→│                     │
 │           │←──────────────────────┤                     │
 │←──────────┤  最终答案或下一次调用  │                     │
~~~

在这种由应用执行自定义函数的方式下，一次工具查询再由模型总结，通常涉及两次模型请求和一次本地执行。如果第一个请求直接产生答案，可能一次工具都没调用。对于“刚才这次重建过了吗”一类必须查实时记录的问题，可以先由程序读取报告，或明确要求调用指定读工具。

### CAD 逆向 Agent 落地示例

用户问“任务 R17 是已经失败了，还是只缺 Creo 检查？”以 [OpenAI Responses 的函数调用协议](https://developers.openai.com/api/docs/guides/function-calling)为例，以下是简化的返回项。

~~~json
{
  "type": "function_call",
  "name": "read_evaluation_report",
  "call_id": "call_17",
  "arguments": "{\"run_id\":\"R17\"}"
}
~~~

`arguments` 在这里是 JSON 字符串。应用解码并验证后，按已认证的用户和项目查找 R17，在对应产物目录读取 `metrics/evaluation.json`。假设只有 Creo 未执行、其他五项通过，结果回传项可以缩成这样。

~~~json
{
  "type": "function_call_output",
  "call_id": "call_17",
  "output": "{\"run_id\":\"R17\",\"status\":\"INCOMPLETE\",\"not_run\":[\"creo\"]}"
}
~~~

`run_id` 标识业务任务，`call_id` 关联这一轮的请求与结果。同一个任务可以被问很多次。模型根据这份结果可以回答“R17 的独立评估尚未完成，缺少 Creo 检查”。如果用户还想知道缺少检查的原因，就要再查执行配置。

下面是手动维护上下文的控制循环示意。`dispatch_checked` 代表应用的白名单分发器，负责解析、校验、授权和执行，返回可序列化的成功结果或错误对象。

~~~python
import json

def answer(client, model, messages, tools, dispatch_checked):
    for _ in range(4):
        r = client.responses.create(
            model=model, input=messages, tools=tools
        )
        if r.status != "completed":
            raise RuntimeError(f"模型响应未完成 {r.status}")
        messages.extend(r.output)
        calls = [x for x in r.output if x.type == "function_call"]
        if not calls:
            return r.output_text
        for c in calls:
            result = dispatch_checked(c.name, c.arguments)
            messages.append({
                "type": "function_call_output",
                "call_id": c.call_id,
                "output": json.dumps(result, ensure_ascii=False),
            })
    raise RuntimeError("达到模型调用上限，请保留已有任务记录")
~~~

这里限制的是模型请求次数。生产环境还要限制每批及累计工具数，涉及写操作时要单独授权。若接口允许拒答，应用还应识别拒答项和空正文，不能把它们登记为已解决。

### 工程高频踩坑点

1. **只收集第一条调用。** 用户比较两个版本时，一次响应可能包含多条调用。遍历全部调用，按各自的 `call_id` 配对，异步返回也不能按完成顺序猜归属。
2. **只把函数结果拼成用户消息。** 丢失原调用上下文，后续可能重复查同一件。按接口保留原响应项，包括协议要求随调用传回的推理项，再追加对应输出。

<details><summary>面试追问与参考思路</summary>

**模型已经说“已成功读取报告”，如何证明它真的读过？**

检查本轮是否有对应的调用 ID、通过授权的任务编号、执行结果和报告版本。对必须基于当次数据回答的问题，如果这些记录不存在，就不展示验收结论。

**调用 ID 能防止同一任务被启动两遍吗？**

模型重新生成请求可能分配新 ID。启动任务需要应用层的幂等标识，把同一次业务提交映射到唯一作业，重复请求返回已有作业状态。

</details>

### 速记要点

> Function Calling 把模型提议、程序执行和结果回传连起来。调用 ID 管消息配对，任务 ID 管业务对象，幂等标识管重复提交。

<span id="q13"></span>

## 第 13 题　Tool Schema 怎么写，才能少选错工具、少填错参数

### 核心原理

模型决定调用哪个工具时，先看到名字、说明和参数。假如三个工具都叫“处理模型”，参数都是一个字符串 `options`，模型只能靠猜测补齐含义。好的工具定义应当让调用者知道何时选它、何时排除它、要提交什么以及会产生什么后果。

我会先把三种意图分开。

| 工具名 | 何时调用 | 要避免的误用 |
| --- | --- | --- |
| `inspect_stl_quality` | 检查原始三角网缺陷 | 不能据此断言最终 STEP 已验收 |
| `read_evaluation_report` | 读取指定运行的独立评估 | 不触发重新拟合 |
| `run_stl_to_step` | 明确需要新建一次重建 | 只看历史结果时不要调用 |

### CAD 逆向 Agent 落地示例

整件重建的 Python 函数接收 `levels`、`feedback_rounds` 和 `feature_mode`。下面采用 Responses 函数工具格式，假设应用已把当前唯一选中的 STL 绑定到会话，输入文件、新输出目录和 Creo 环境都由后端提供。

~~~json
{
  "type": "function",
  "name": "run_stl_to_step",
  "description": "对当前已授权的 STL 新建一次耗时重建任务，返回任务编号。已有结果查询请用 read_evaluation_report。",
  "strict": true,
  "parameters": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "levels": {
        "type": "integer",
        "minimum": 2,
        "description": "细分层数，沿用入口默认配置时填 3。"
      },
      "feedback_rounds": {
        "type": "integer",
        "minimum": 0,
        "description": "误差反馈轮数，默认 2，明确关闭时填 0。"
      },
      "feature_mode": {
        "type": "string",
        "enum": ["smooth-guided", "visualization-only"],
        "description": "默认使用 smooth-guided 让平顺特征线引导拟合。仅做展示对照才选 visualization-only。"
      }
    },
    "required": ["levels", "feedback_rounds", "feature_mode"]
  }
}
~~~

这是三个字段都必填的接口。描述中的默认值是填写建议，执行器不会因为看到 `description` 就自动补齐参数。若用户没有指定任何参数，另一种做法是让后端用固定配置启动，直接从模型接口里去掉可由程序确定的字段。

原生整件 CLI 对应的参数名分别是 `--levels`、`--feedback-rounds` 和 `--feature-mode`。应用应显式映射这三个值。输入目标不唯一时，先让用户选定模型或限定可选 ID，避免模型拼出本地路径。

### 工程高频踩坑点

1. **复用邻近模块的参数表。** 独立预处理的 `--mode auto` 和整件入口的 `--feature-mode` 语义不同。对照实际入口的枚举和默认值建表，再检查最终传给子进程的参数。
2. **整数下界合法，就默认能运行。** 极高细分层数仍可能耗尽资源。将算法约束和服务所允许的资源上限分开检查，超出预算时返回原因，不静默改值。

<details><summary>面试追问与参考思路</summary>

**如何验证工具说明真的变好了？**

固定模型和候选工具集合，使用“看看上次结果”“按上次配置再做一件”“只展示特征线”等相近问法，分别统计选错工具和参数填错的次数。对同一任务再检查参数映射后的实际执行配置。

**设置了特征引导，就能说所有特征线都参与了拟合吗？**

不能。`feature_mode` 是配置，`run.json` 中的 `used_rings` 记录实际参与拟合的闭环数，还要区分检测出的数量和实际使用的数量。

</details>

### 速记要点

> 工具描述先划清适用范围，Schema 再限定形状和取值。后端掌握的文件、权限和资源配置尽量不交给模型填写。

<span id="q14"></span>

## 第 14 题　工具扩到上百个以后，模型怎么找对那一个

### 核心原理

几十个工具一起放进请求，会占用上下文。更麻烦的是很多定义只差一个动词。读报告、重算报告、恢复导出和重新拟合都可能出现“评估”“STEP”“模型”这些词。

假设有 100 个工具，每个定义平均 250 个 Token，全量发送就要约 25,000 个 Token。如果每次只加载 6 个完整定义，定义本身约占 1,500 个 Token。还要加上路由、搜索和额外往返成本，实际收益要通过请求记录核算。

可以分三层缩小范围。

~~~text
工具注册表
  → 按身份、权限、环境和任务状态过滤
  → 根据当前意图选择领域，检索可能相关的工具
  → 注入少量完整定义，由模型选择并填写参数
~~~

常用且不会产生副作用的入口可以常驻。长尾工具只保留短描述，搜索命中后再加载详细参数。在支持工具搜索的接口上可以使用[延迟加载机制](https://developers.openai.com/api/docs/guides/tools-tool-search)，也可以自己维护工具目录和候选集。

### CAD 逆向 Agent 落地示例

假设用户问“图上明明有特征线，怎么没参与拟合？”这里的核心动词是“解释”。同一条特征线可能出现在检测结果、展示图或拟合过程里。

1. 只读会话先排除整件重建和修改配置的工具。
2. 从当前记录中查 `feature_mode`、检测来源和 `used_rings`。
3. 如果有 `feature_fit` 引用，再按记录读取对应逐环材料。若只看到独立预处理的 `visualization-only`，仍需查整件入口的配置。
4. 没有匹配记录时说明还缺哪个运行版本，保留扩大只读检索范围的入口。

这样就不会因为“拟合”二字把问题直接路由到重建任务。要是用户改问“把特征引导关掉做对照”，才需要进入新任务的配置与授权流程。

### 工程高频踩坑点

1. **第一层分类错了，后面没有补救。** 只取排名第一的工具类别容易漏掉跨模块问题。对含混查询保留几组候选，允许在授权范围内重新搜索。
2. **只统计最终选对多少工具。** 候选里根本没出现正确工具，换参数提示没有用。分别记录正确工具进入候选的比例和进入之后被选中的比例。

<details><summary>面试追问与参考思路</summary>

**为什么不把所有操作合并成一个 `execute(command)`？**

命令字符串丢掉了工具粒度的类型、权限和审计信息，也让模型承担路径与转义细节。可以合并参数明确的同类查询，写操作、代价高的重建和纯读取应保留各自的授权边界。

**候选数量怎么定？**

用代表性任务画出候选数量与召回率、工具误选率、Token、总耗时的关系。优先保证高代价场景选对工具，若增大集合只增加干扰，就改善描述和检索。

</details>

### 速记要点

> 动态加载用更小的候选集合换取更低的上下文开销，也引入了漏召回的风险。先过滤权限，分别检查“有没有找到”和“找到后有没有选对”。

<span id="q15"></span>

## 第 15 题　有了 Function Calling，为什么还要 MCP

### 核心原理

在一个 Python 脚本里，模型提出函数调用，应用查字典找到函数即可。换到另一个桌面助手、编辑器或团队服务，往往又要写一遍工具发现、参数转换、结果回传和连接管理。

MCP（Model Context Protocol）规范应用如何与外部能力提供方通信。Function Calling 处理模型怎样表达调用意图，两者可以接在同一条链上。

| 角色 | 职责 | 本例 |
| --- | --- | --- |
| Host | 组织会话、模型、权限、用户交互 | CAD 诊断助手 |
| Client | 对接一个 Server，发送请求并接收结果 | Host 内的几何客户端 |
| Server | 描述并提供工具、资源或提示模板 | 包装 Python 入口和原生引擎的服务 |

一个 Host 可以管理多个 Client，比如分别连向文档服务和几何任务服务。其中工具适合表示可调用的动作，资源适合暴露只读资料，提示模板则用来沉淀常用交互方式（详见 [MCP 架构说明](https://modelcontextprotocol.io/docs/learn/architecture)）。

### CAD 逆向 Agent 落地示例

~~~text
模型 ←── 函数定义、调用请求、结果 ──→ Host
                                      ├─ Client A → 文档服务
                                      └─ Client B → 几何 MCP Server
                                                       ├─ STL 质量预检
                                                       ├─ 评估报告读取
                                                       └─ 隔离的重建进程
~~~

以 [MCP 2025-11-25 生命周期](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)为具体示例。Client 通过 `initialize` 协商版本和能力，收到成功响应后发送 `notifications/initialized`。支持工具时，用 `tools/list` 获得清单。Host 选取授权工具，将名称、说明和 `inputSchema` 转换成模型接口需要的定义。拿到模型请求后，Client 发出[工具调用](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)。

~~~json
{
  "jsonrpc": "2.0",
  "id": 41,
  "method": "tools/call",
  "params": {
    "name": "inspect_stl_quality",
    "arguments": {"mesh_id": "part-7"}
  }
}
~~~

Server 将受控编号映射到文件，用 `tools.stl_quality.core.read_stl` 读取网格，再调用 `inspect_mesh`，从 `QualityResult.report` 提取 `prepartition_gate`。其中 `closed_surface` 检查是否存在仅一面使用的边，`self_intersection_certified` 在当前预检实现中为假。回复应说明未认证自交情况，不能将闭合字段扩大解释成制造验收通过。

这里的 JSON-RPC `id=41` 只负责 Client 与 Server 的请求配对。Host 还要保存第 12 题中模型侧的 `call_id`，将工具结果送回正确的模型调用。

### 工程高频踩坑点

1. **调试日志污染 stdio。** 本机 stdio 通道用标准输入输出传输协议消息（见 [传输规范](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)）。Server 日志应写到标准错误，几何子进程的标准输出也要单独捕获，避免进度文本混进协议流。
2. **工具能被发现就算验收成功。** 清单出现只说明服务声明了这个工具。还要用已知输入验证实际预检、受限对象拒绝、异常回传和运行结束后的进程状态。

<details><summary>面试追问与参考思路</summary>

**需要把所有 C++ 模块都重写成 Python 吗？**

不需要。Python 可以管理协议和任务，既有 C++ 库或程序仍负责几何计算。若原生模块崩溃可能带走整个宿主，则把引擎放在独立进程里。

**只有一个本地脚本，是否一定需要 MCP？**

先直接注册函数更容易验证任务价值。需要跨客户端复用、独立部署或统一发现时再引入 MCP，并明确连接失败、认证与版本兼容的维护成本。

</details>

### 速记要点

> Function Calling 连接模型与调用意图，MCP 连接宿主应用与外部能力。协议能复用接入工作，几何质量和操作权限仍需工具与后端把关。

<span id="q16"></span>

## 第 16 题　退出码非零时，怎样判断该重试还是回滚

### 核心原理

一次任务可以在不同层次上失败。参数根本没被接受，重试同一请求没有意义。进程中途崩溃，旧状态可能来不及更新。程序正常完成检查并报告超差，则已经给出了有效的业务结论。

~~~text
接到请求 → 参数校验 → 分配独立任务 → 启动子进程
                                      ↓
                         读取退出码、清单与评估
                           ├─ 未执行或中止 → 定位原因
                           ├─ 已评估但未过 → 保留证据
                           └─ 满足交付条件 → 提交候选
~~~

给模型返回错误时，可以约定一个简洁对象。下例只表示拟议接口，`retryable` 表示是否允许自动再次提交同一业务操作。

~~~json
{
  "run_id": "R17",
  "stage": "reconstruction",
  "kind": "timeout",
  "retryable": false,
  "next_action": "核对工作进程是否仍在运行，再读取已有记录"
}
~~~

MCP 也要区分协议错误与工具执行错误。按前述规范，未知工具等协议层问题可以返回 JSON-RPC 错误，工具本身执行失败可在结果中标记 `isError: true`。读报告成功且报告内容为 `FAIL`，读操作本身依然成功。

### CAD 逆向 Agent 落地示例

`python -m tools.stl_to_step` 在正常返回时把 `PASS`、`FAIL`、`INCOMPLETE` 分别映射为 0、1、2。入口捕获一般执行异常时也返回 1，命令行参数解析失败还可能返回 2。只读退出码无法还原业务结果。

| 观察到的组合 | 可以得出的判断 | 建议动作 |
| --- | --- | --- |
| 返回 1，`run.status=delivered`，`quality_status=FAIL` | 成品资料已生成，独立评估失败 | 查 `metrics/evaluation.json` 的失败项及错误字段 |
| 返回 1，`run.status=failed` | 执行流程中止 | 查 `stage` 和 `error`，保留已有材料 |
| 返回 2，评估明确为 `INCOMPLETE` | 有未运行项且已执行项无失败 | 读取 `not_run`，确认缺的是哪项能力 |
| 进程异常退出，缺清单或清单仍是 `running` | 缺少可信的最终状态 | 对照进程记录、最后阶段和日志，阻止自动交付 |

原生 Open CASCADE 一旦在进程内触发致命错误，Python 的 `try/except` 未必有机会介入。稳妥的做法是由控制面拉起独立子进程运行引擎，固定可执行文件与参数列表，把标准输出和标准错误都重定向到本次任务日志；如果用 `Popen.communicate(timeout=...)`，超时后仍须主动清理子进程并回收输出（参见 [Python 子进程文档](https://docs.python.org/3/library/subprocess.html)）。

在 Windows 上还可以通过 [Job Object](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects) 管理这次任务关联的进程树。只回收本次作业控制的进程，不能按名称结束用户已经打开的 CAD 软件。

对现有整件入口，调度器预留任务编号和父目录，实际输出子目录必须尚不存在，入口会自行创建。重试使用新目录，原件保持只读。若以后允许自动调参，应事先限制可改参数、变化范围与轮数，每次用同一验收规则重新核验。对于 C++ 曲面缩减，预览和 Apply 分开，替换、修复或质量门失败时保持原模型状态。

### 工程高频踩坑点

1. **把网络超时解释成任务已经停止。** 先查同一幂等标识对应的作业，仍在运行就恢复查询。只有确认原任务已结束且允许重试，才创建新尝试。
2. **失败后把原输出目录清空再跑。** 会丢失唯一错误证据，还可能覆盖可用的旧成果。保留每次尝试的清单与日志，只有候选满足约定条件后才更新正式结果引用。

<details><summary>面试追问与参考思路</summary>

**为什么不让模型自己决定失败后加几层细分？**

误差可能来自分区、源数据或导出，增加层数会改变成本，也未必改善失败区域。先根据失败项缩小原因，只有用户允许、资源预算足够且有明确对照时，才尝试单项调整。验收阈值保持不变。

**缺少 Creo，能否一直重试到通过？**

先检查 `not_run` 和环境配置。完整整件入口要求 Creo 根目录和原生探针成对提供。若缺少对应环境，重复相同请求不会补齐检查。应报告缺项，并确认具备环境后能否对同一产物补验。

</details>

### 速记要点

> 调用是否成功、任务是否结束、质量是否通过需要分别表达。子进程隔离故障，独立目录保留证据，幂等和事务避免重复执行与半成品提交。

---

[上一篇 · Prompt 与结构化输出](/posts/llm-app-02-prompt-structured-output/) · [系列总览](/posts/llm-app-series-index/) · [下一篇 · Agent 架构与记忆](/posts/llm-app-04-agent-architecture-memory/) · [在线专项测验](/exams/llm-app-exam.html?module=3)
