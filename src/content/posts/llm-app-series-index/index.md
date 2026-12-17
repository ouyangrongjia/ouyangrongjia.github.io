---
author: "ouyangrongjia"
pubDatetime: 2026-12-16T20:00:00+08:00
title: "大模型应用岗实习准备：6 大核心模块与 36 个高频考点"
featured: true
draft: false
tags: ["大模型应用", "Agent", "MCP", "RAG", "面试"]
description: "面向大模型应用开发岗的通用学习与面试指南，覆盖 LLM 基础、Prompt 与结构化输出、Tool Calling 与 MCP、Agent 编排、RAG 全链路及评测优化。"
---

这套系列笔记面向**大模型应用开发岗（LLM Application / Agent / RAG）**的零基础入门与实习面试准备。全系列按工程落地顺序拆成 6 个模块、共 36 个高频考点，每个考点都按“核心原理 → 常见工程示例 → 踩坑点 → 面试追问 → 速记要点”组织，不绑定特定垂直业务，方便随时翻阅和背诵。

**[开始在线刷题](/exams/llm-app-exam.html)** · **[从第一篇开始](/posts/llm-app-01-foundations/)**

<span id="route"></span>

## 学习路线

```text
LLM 基础与 API → Prompt 与结构化输出 → Tool Calling 与 MCP
                                              │
     评测、优化与常识 ← RAG 检索全链路 ← Agent 架构与记忆
```

如果是零基础，建议按模块一到模块六顺序通读；如果已经写过基础 API 调用，可以直接从模块三（Tool Calling 与 MCP）切入，再结合模块四到模块六查漏补缺。

### [一 · LLM 基础与 API](/posts/llm-app-01-foundations/)

先把一次 API 调用的底层账算清楚：Token 怎么计费、上下文窗口怎么规划、采样参数控什么、流式延迟怎么量，以及幻觉和模型选型的基本思路。

[1 Token 与窗口](/posts/llm-app-01-foundations/#q1) · [2 多轮对话](/posts/llm-app-01-foundations/#q2) · [3 采样参数](/posts/llm-app-01-foundations/#q3) · [4 SSE 与延迟](/posts/llm-app-01-foundations/#q4) · [5 幻觉](/posts/llm-app-01-foundations/#q5) · [6 模型选型](/posts/llm-app-01-foundations/#q6)

[模块一专项练习](/exams/llm-app-exam.html?module=1)

### [二 · Prompt 与结构化输出](/posts/llm-app-02-prompt-structured-output/)

从“靠感觉写提示词”过渡到工程可控：Zero-shot / Few-shot / CoT 的边界、JSON Schema 与 Pydantic 强校验、长上下文信息遗漏、Prompt 注入防护和版本回归。

[7 提示策略](/posts/llm-app-02-prompt-structured-output/#q7) · [8 结构化输出](/posts/llm-app-02-prompt-structured-output/#q8) · [9 长文本退化](/posts/llm-app-02-prompt-structured-output/#q9) · [10 注入防护](/posts/llm-app-02-prompt-structured-output/#q10) · [11 版本回归](/posts/llm-app-02-prompt-structured-output/#q11)

[模块二专项练习](/exams/llm-app-exam.html?module=2)

### [三 · Tool Calling 与 MCP](/posts/llm-app-03-tool-calling-mcp/)

搞懂大模型怎么“长出手脚”调用外部程序：函数调用消息闭环、Tool Schema 编写规范、上百个工具时的动态路由、MCP 协议架构，以及工具超时、异常与幂等容错。

[12 调用闭环](/posts/llm-app-03-tool-calling-mcp/#q12) · [13 工具 Schema](/posts/llm-app-03-tool-calling-mcp/#q13) · [14 工具路由](/posts/llm-app-03-tool-calling-mcp/#q14) · [15 MCP](/posts/llm-app-03-tool-calling-mcp/#q15) · [16 故障与回滚](/posts/llm-app-03-tool-calling-mcp/#q16)

[模块三专项练习](/exams/llm-app-exam.html?module=3)

### [四 · Agent 架构与记忆](/posts/llm-app-04-agent-architecture-memory/)

解决多步任务的控制权问题：Workflow 和 Agent 怎么选、ReAct / Plan-and-Execute / Reflection 如何组合、防死循环与预算控制、多智能体协作、Memory 压缩，以及人工审批与沙箱安全。

[17 工作流与 Agent](/posts/llm-app-04-agent-architecture-memory/#q17) · [18 三种编排模式](/posts/llm-app-04-agent-architecture-memory/#q18) · [19 停止条件](/posts/llm-app-04-agent-architecture-memory/#q19) · [20 多智能体](/posts/llm-app-04-agent-architecture-memory/#q20) · [21 记忆管理](/posts/llm-app-04-agent-architecture-memory/#q21) · [22 确认与沙箱](/posts/llm-app-04-agent-architecture-memory/#q22)

[模块四专项练习](/exams/llm-app-exam.html?module=4)

### [五 · RAG 检索全链路](/posts/llm-app-05-rag-pipeline/)

大模型应用面试几乎必考的模块：RAG 与长上下文/微调的边界、建库到生成的全链路拆解、Chunk 切分策略、BM25 + 向量混合检索与 Rerank、Query 改写，以及 GraphRAG / Agentic RAG。

[23 知识接入选型](/posts/llm-app-05-rag-pipeline/#q23) · [24 检索链路](/posts/llm-app-05-rag-pipeline/#q24) · [25 文档切块](/posts/llm-app-05-rag-pipeline/#q25) · [26 混合与精排](/posts/llm-app-05-rag-pipeline/#q26) · [27 Query 改写](/posts/llm-app-05-rag-pipeline/#q27) · [28 图与主动检索](/posts/llm-app-05-rag-pipeline/#q28)

[模块五专项练习](/exams/llm-app-exam.html?module=5)

### [六 · 评测、优化与训练推理常识](/posts/llm-app-06-eval-optimization-basics/)

区分“玩具 Demo”和“工程落地”的关键板块：离线评测集与分环节指标、Tracing 排障、缓存与并发降本提速，再加上面试常顺嘴问到的训练阶段、LoRA、KV Cache、vLLM 和主流框架取舍。

[29 黄金评测集](/posts/llm-app-06-eval-optimization-basics/#q29) · [30 分环节指标](/posts/llm-app-06-eval-optimization-basics/#q30) · [31 链路追踪](/posts/llm-app-06-eval-optimization-basics/#q31) · [32 降本提速](/posts/llm-app-06-eval-optimization-basics/#q32) · [33 训练阶段](/posts/llm-app-06-eval-optimization-basics/#q33) · [34 LoRA](/posts/llm-app-06-eval-optimization-basics/#q34) · [35 推理部署](/posts/llm-app-06-eval-optimization-basics/#q35) · [36 框架取舍](/posts/llm-app-06-eval-optimization-basics/#q36)

[模块六专项练习](/exams/llm-app-exam.html?module=6)

## 配套练习与独立项目

* **在线题库**：支持全量模拟考（倒计时）、按模块专项练、错题重练和错题导出 Markdown，浏览器本地自动保存进度。[打开考试系统](/exams/llm-app-exam.html)
* **独立项目文章**：如果你对我的工程项目背景感兴趣，可以单独看这篇 [STL 到 STEP 参数化重建与 CAD 诊断 Agent 规划](/posts/stl-to-step-brep-and-cad-agent/)。
