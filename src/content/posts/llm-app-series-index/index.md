---
author: "ouyangrongjia"
pubDatetime: 2026-12-16T20:00:00+08:00
title: "大模型应用岗实习准备，从一份 CAD 重建报告开始"
featured: true
draft: false
tags: ["大模型应用","Agent","MCP","RAG","CAD逆向"]
description: "6 篇学习笔记、36 个知识点、一篇工业几何项目实录和 48 道交互题。循着真实的工程问题学习 Agent、MCP 与 RAG。"
---

如果把一份重建报告交给大模型，报告里同时写着 `creo.passed=true` 和 `status=FAIL`，它能不能说清楚为什么一个闭合实体依然没过验收？如果继续追问“问题出在哪”，它是先去翻证据，还是直接把整个任务重跑一遍？

围绕这个问题，我把准备大模型应用岗实习需要补的知识整理成了六篇笔记。阅读门槛不高，能看懂基本函数和 JSON 就够；没有 CAD 背景的话，可以先把 STL 理解成三角网格，把 STEP 理解成这里用于交换曲面实体的文件格式。

**[开始在线考试](/exams/llm-app-exam.html)** · **[阅读工业几何项目实录](/posts/stl-to-step-brep-and-cad-agent/)**

<span id="route"></span>

## 学习路线

```text
读懂一次调用 → 约束参数 → 执行工具
                               │
     评测与优化 ← 找到证据 ← 管理任务状态
```

初次接触可以按顺序通读；如果已经写过 API 调用，直接从第三篇切入也行。若以项目面试为目标，建议先看实录里的两个失败指标，再回头对照第 16、19、29 题，试着讲清楚什么时候该重试、怎样设置停止条件，以及如何证明方案有效。下面的数字可直接跳到对应知识点。

### [一 · LLM 基础与 API](/posts/llm-app-01-foundations/)

同一份 JSON，哪些字段值得占用上下文？从实测分词开始，算一笔三轮对话的账，再把模型等待时间和几何计算时间分开。

[1 Token 与窗口](/posts/llm-app-01-foundations/#q1) · [2 多轮对话](/posts/llm-app-01-foundations/#q2) · [3 采样参数](/posts/llm-app-01-foundations/#q3) · [4 SSE 与延迟](/posts/llm-app-01-foundations/#q4) · [5 幻觉](/posts/llm-app-01-foundations/#q5) · [6 模型选型](/posts/llm-app-01-foundations/#q6)

[练习这 8 题](/exams/llm-app-exam.html?module=1)

### [二 · Prompt 与结构化输出](/posts/llm-app-02-prompt-structured-output/)

一句“只看特征线”到底要展示旧图，还是启动诊断？先澄清动作，再用 Schema、Pydantic 和回归样本守住参数边界。

[7 提示策略](/posts/llm-app-02-prompt-structured-output/#q7) · [8 结构化输出](/posts/llm-app-02-prompt-structured-output/#q8) · [9 长文本退化](/posts/llm-app-02-prompt-structured-output/#q9) · [10 注入防护](/posts/llm-app-02-prompt-structured-output/#q10) · [11 版本回归](/posts/llm-app-02-prompt-structured-output/#q11)

[练习这 8 题](/exams/llm-app-exam.html?module=2)

### [三 · Tool Calling 与 MCP](/posts/llm-app-03-tool-calling-mcp/)

模型明明返回了参数，程序却没有动。顺着调用编号找到真正负责执行的宿主，再看工具服务复用、超时处理与幂等设计。

[12 调用闭环](/posts/llm-app-03-tool-calling-mcp/#q12) · [13 工具 Schema](/posts/llm-app-03-tool-calling-mcp/#q13) · [14 工具路由](/posts/llm-app-03-tool-calling-mcp/#q14) · [15 MCP](/posts/llm-app-03-tool-calling-mcp/#q15) · [16 故障与回滚](/posts/llm-app-03-tool-calling-mcp/#q16)

[练习这 8 题](/exams/llm-app-exam.html?module=3)

### [四 · Agent 架构与记忆](/posts/llm-app-04-agent-architecture-memory/)

同一个失败作业为什么会被连续跑三遍？靠状态机、预算和权限划清停止点；一旦源文档变动，旧确认也应随之失效。

[17 工作流](/posts/llm-app-04-agent-architecture-memory/#q17) · [18 三种编排模式](/posts/llm-app-04-agent-architecture-memory/#q18) · [19 停止条件](/posts/llm-app-04-agent-architecture-memory/#q19) · [20 多智能体](/posts/llm-app-04-agent-architecture-memory/#q20) · [21 记忆](/posts/llm-app-04-agent-architecture-memory/#q21) · [22 确认与沙箱](/posts/llm-app-04-agent-architecture-memory/#q22)

[练习这 8 题](/exams/llm-app-exam.html?module=4)

### [五 · RAG 检索全链路](/posts/llm-app-05-rag-pipeline/)

检索时同时命中了 0.03 和 0.05 mm，哪一个才是本次验收的限值？顺着配置定义、调用位置和版本关系查证，找出程序实际采用的数值。

[23 知识接入选型](/posts/llm-app-05-rag-pipeline/#q23) · [24 检索链路](/posts/llm-app-05-rag-pipeline/#q24) · [25 文档切块](/posts/llm-app-05-rag-pipeline/#q25) · [26 混合与精排](/posts/llm-app-05-rag-pipeline/#q26) · [27 Query 改写](/posts/llm-app-05-rag-pipeline/#q27) · [28 图与主动检索](/posts/llm-app-05-rag-pipeline/#q28)

[练习这 8 题](/exams/llm-app-exam.html?module=5)

### [六 · 评测、优化与训练推理常识](/posts/llm-app-06-eval-optimization-basics/)

新方案演示成功了，怎么证明值得合入？从黄金样例、可追踪的中间结果谈到成本，再追到模型训练和显存占用。

[29 黄金集](/posts/llm-app-06-eval-optimization-basics/#q29) · [30 分环节指标](/posts/llm-app-06-eval-optimization-basics/#q30) · [31 追踪](/posts/llm-app-06-eval-optimization-basics/#q31) · [32 降本提速](/posts/llm-app-06-eval-optimization-basics/#q32) · [33 训练阶段](/posts/llm-app-06-eval-optimization-basics/#q33) · [34 LoRA](/posts/llm-app-06-eval-optimization-basics/#q34) · [35 推理部署](/posts/llm-app-06-eval-optimization-basics/#q35) · [36 框架取舍](/posts/llm-app-06-eval-optimization-basics/#q36)

[练习这 8 题](/exams/llm-app-exam.html?module=6)

## 把知识放回项目

[从 STL 到 STEP，再到 CAD 诊断 Agent](/posts/stl-to-step-brep-and-cad-agent/) 分为两部分：前半篇顺着源码走完一次整件重建和一次曲面缩减，讲清水密性、双向偏差、跨内核验收与事务性 Apply；后半篇设计只读诊断、受控作业和离线评测，明确区分已落地能力和仍在规划中的部分。

## 怎样使用题库

| 模式 | 适合什么时候用 |
| --- | --- |
| 全量模拟考 | 60 分钟，24 道概念单选、18 道工程场景、6 道开放面试题 |
| 模块专项 | 每篇对应 8 题，不限时。先写自己的回答，再展开自评标准 |
| 错题重练 | 回到知识点复习后再答，能把题干、答案和解析导成 Markdown |

成绩和答题草稿保存在当前浏览器，换设备前可以先导出错题。客观题按标准答案自动判分，开放题按四项标准自评。

[从第一篇开始](/posts/llm-app-01-foundations/) · [打开考试系统](/exams/llm-app-exam.html)
