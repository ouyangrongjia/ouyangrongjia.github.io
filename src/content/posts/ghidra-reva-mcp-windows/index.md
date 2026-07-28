---
author: "ouyangrongjia"
pubDatetime: 2026-07-28T21:57:25+08:00
title: "把 Ghidra 接入 Codex：Windows 逆向 MCP 工具链部署实录"
featured: true
tags: ["逆向工程", "MCP", "Ghidra", "Windows"]
description: "从受 IDA Pro 许可证限制的方案转向 Ghidra 与 ReVa，记录一套可验证、可撤销、仅监听本机的 Windows 逆向分析工具链。"
---

最初的目标，是把 [IDA Pro MCP](https://github.com/mrexodia/ida-pro-mcp) 接入 Codex，让模型能够读取反编译结果、追踪交叉引用并整理分析数据库。实际配置后才发现：MCP 客户端虽然能安装，真正运行仍依赖有效的 IDA Pro 和 `idalib`；项目也明确写明不支持 IDA Free。

如果只是为了建立一套可用的 AI 辅助逆向环境，立即购买 IDA Pro 并不划算。我最终换成了下面这条完全免费的主线：

```text
Codex
  │ MCP over HTTP
  ▼
ReVa Application Plugin（127.0.0.1:8080）
  │ Ghidra 项目与服务生命周期
  ▼
ReVa Plugin（Code Browser）
  │ 反编译、交叉引用、类型与数据库操作
  ▼
Ghidra
```

这篇文章记录实际部署过程、踩过的坑和最终验收结果。重点不是“装了哪些软件”，而是如何证明整条链路真的可用。

## 先说结论

最终环境由八个组件组成：

| 工具                |       部署版本 | 作用                                |
| ------------------- | -------------: | ----------------------------------- |
| Eclipse Temurin JDK |     21.0.11.10 | 为 Ghidra 提供独立的 JDK 21         |
| Ghidra              |         12.1.2 | 原生二进制静态分析与反编译          |
| ReVa                |          7.3.0 | 将 Ghidra 的分析能力暴露为 MCP 工具 |
| x64dbg              |     2026.05.27 | Windows 原生程序动态调试            |
| Detect It Easy      |           3.21 | 识别 PE 架构、编译器、壳和文件类型  |
| Frida Tools         |        14.10.4 | 运行时插桩、函数跟踪和参数观察      |
| ILSpy               |    10.1.1.8388 | .NET 程序集反编译                   |
| System Informer     | 3.2.25011.2103 | 观察进程、模块、线程和句柄          |

工具统一放在 `D:\Tools\ReverseEngineering`，分析项目放在 `D:\ReverseEngineering\Projects`。便携工具不注册后台服务，也不加入开机启动。

验收时，Ghidra 成功分析了 Windows 自带的 `choice.exe`；ReVa 暴露 83 个 MCP 工具，能够读取函数、字符串、反编译结果和交叉引用，也完成了一次可撤销的变量重命名。关闭 Ghidra 后，MCP 端口随之消失。

## 为什么没有继续使用 IDA Pro MCP

`ida-pro-mcp` 本身功能很完整，但它只是 IDA 的适配层，不是一个独立反编译器。安装插件、创建 Python 环境、运行 `idalib-mcp --help`，只能证明 MCP 包安装成功，不能证明可以分析二进制。

真正的运行条件还包括：

- IDA Pro 8.3 或更高版本，官方建议使用 9.x；
- 可用的本地反编译器和已激活的 `idalib`；
- IDA Free 不受支持。

因此，“Codex 中显示插件已启用”和“逆向链路可工作”是两件事。第一次尝试只满足了前者：系统中不存在 `idalib.dll`，`ida-install-dir` 也是空值。继续配置只会把许可证缺失包装成更复杂的环境问题。

Ghidra 加 ReVa 的替代方案则没有这层商业依赖。[Ghidra 12.1.2](https://github.com/NationalSecurityAgency/ghidra/releases/tag/Ghidra_12.1.2_build) 使用 JDK 21；[ReVa 7.3.0](https://github.com/cyberkaida/reverse-engineering-assistant/releases/tag/v7.3.0) 已加入 Ghidra 12.1 支持、异步分析、工具开关和 PyGhidra 脚本能力，版本组合是明确匹配的。

## 部署日志

### 1. 先隔离目录和 Java

Ghidra 需要 64 位 JDK 21。这里没有修改全局 Java 选择，而是在 Ghidra 的 `support\launch.properties` 中单独设置：

```properties
JAVA_HOME_OVERRIDE=C:/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot
```

这个细节很重要。JDK 安装器一度修改了系统 `JAVA_HOME` 和 `Path`，但这不属于部署目标，因此随后恢复了原有全局 Java，只让 Ghidra 使用 Temurin 21。

核心安装包都做了 SHA-256 校验：

```text
ghidra_12.1.2_PUBLIC_20260605.zip
b62e81a0390618466c019c60d8c2f796ced2509c4c1aea4a37644a77272cf99d

ghidra_12.1_PUBLIC_20260613_reverse-engineering-assistant.zip
ac260d8fb839168b381b62608fd98022e5d04b98e48639f757432a8f42406b45
```

在 PowerShell 中可以这样复核：

```powershell
Get-FileHash .\ghidra_12.1.2_PUBLIC_20260605.zip -Algorithm SHA256
```

### 2. ReVa 扩展必须放到正确层级

第一次解压时，把 ReVa 放进了 Ghidra 根目录的顶层 `Extensions`。这个目录容易被误认为是已安装扩展目录，实际上当前版本应位于：

```text
Ghidra\Extensions\reverse-engineering-assistant
```

完整路径是：

```text
D:\Tools\ReverseEngineering\Ghidra\ghidra_12.1.2_PUBLIC\
  Ghidra\Extensions\reverse-engineering-assistant
```

修正后，无界面启动能够识别扩展，但首次启用仍要经过 Ghidra 图形界面。这不是安装失败，而是 Ghidra 的插件配置机制。

### 3. ReVa 要在两个窗口分别启用

这是整个部署中最容易混淆的一步：

1. 在 Ghidra 项目窗口启用 `ReVa Application Plugin`；
2. 打开一个程序，在 Code Browser 中启用 `ReVa Plugin`；
3. 在 Code Browser 执行 `File > Save Tool`。

二者职责不同：前者管理项目级 MCP 服务，后者把当前程序的分析能力接入服务。只启用其中一个，可能看到插件，却无法读取当前程序。

另一个坑是设置位置。`ReVa Server Options` 和 `ReVa Tool Groups` 位于**项目主窗口**的 `Edit > Tool Options`，不在 Code Browser 的同名窗口里。

### 4. MCP 只监听本机，并关闭脚本工具

ReVa 默认提供 PyGhidra 脚本执行能力。它很强，但也意味着 MCP 客户端可能在 Ghidra 进程中运行 Python。当前目标只需要反编译、交叉引用、重命名、注释和类型修改，所以在 `ReVa Tool Groups` 中关闭了 `Scripting`。

服务设置为：

```text
Server Host = 127.0.0.1
Server Port = 8080
```

随后在 Codex 中注册：

```powershell
codex mcp add reva --url http://localhost:8080/mcp/message
```

这里不应把 `0.0.0.0:8080` 当作“更方便”的配置。ReVa 官方也提醒：如果服务暴露到共享主机或网络，应启用 API Key，或者关闭脚本支持。对单机交互分析而言，回环地址加禁用脚本是更小的攻击面。

原先无效的 `idalib` MCP 和 `ida-pro-mcp` 插件随后被移除，避免 Codex 同时看到两个用途重叠、但只有一个可用的逆向后端。

### 5. 补齐静态分析之外的工具

Ghidra 解决的是静态分析，不应承担所有任务：

- Detect It Easy 用于第一轮分流：先确认 PE32/PE64、原生代码或 .NET、编译器特征和是否存在壳；
- ILSpy 专门处理 .NET 程序集，比让 Ghidra 硬啃托管代码更合适；
- x64dbg 用于断点、线程、异常和运行时内存；
- Frida 用于可重复的函数调用跟踪和参数差分；
- System Informer 用于确认实际加载的模块、线程和句柄。

Frida 使用 `uv` 安装，避免裸 `pip` 落入机器上已有的 Miniconda 环境：

```powershell
uv tool install frida-tools==14.10.4
uv tool list
frida --version
frida-ps
```

当前 `uv tool list` 显示 `frida-tools v14.10.4`，而 `frida --version` 输出 `17.16.4`。两者来自不同的版本字段，不能据此判断安装漂移。

## 最终怎样验收

我没有把“程序能启动”当作完成标准，而是为每一层设置了可观察结果。

| 检查项                   | 实际结果                                               |
| ------------------------ | ------------------------------------------------------ |
| Ghidra 导入 `choice.exe` | 自动分析完成，得到 1430 字符的 C 反编译结果            |
| ReVa 工具发现            | 共 83 个工具，`Scripting` 相关工具不存在               |
| 程序读取                 | 识别出 94 个函数，并能读取字符串和反编译内容           |
| 交叉引用                 | 测试函数检出 3 个入向引用、34 个出向引用               |
| 写入链路                 | `iVar1 → reva_link_test → iVar1` 重命名并回滚          |
| 网络边界                 | `8080` 仅监听 `127.0.0.1`                              |
| Codex 配置               | 存在 `reva`，不存在 `idalib`                           |
| x64dbg                   | 打开 `choice.exe` 并停在初始断点，退出后无残留调试进程 |
| Detect It Easy           | 正确识别 PE64                                          |
| Frida                    | 能枚举本机进程                                         |
| ILSpy                    | 成功加载并反编译 `System.Text.Json.dll`                |
| System Informer          | 能查看测试进程的模块、线程和句柄                       |

端口可以用下面的命令复核：

```powershell
Get-NetTCPConnection -LocalPort 8080 -State Listen |
  Select-Object LocalAddress, LocalPort, OwningProcess
```

验收中最有意义的是“重命名再回滚”。只读测试可以证明网络通，但无法证明 ReVa 能正确修改 Ghidra 数据库；只做修改又可能污染测试项目。可撤销写入同时覆盖了读写链路和清理要求。

## 逆向 MCP 到底提供了什么

MCP 没有提高 Ghidra 反编译器本身的准确率。它提供的是结构化访问层，让模型可以反复执行并组织这些动作：

```text
枚举函数与字符串
→ 从可疑入口查交叉引用
→ 读取调用者和被调用者
→ 对照反编译与汇编
→ 恢复名称、类型和注释
→ 保存证据与分析结论
```

模型擅长把大量零散信息整理成调查路径；Ghidra 负责地址、指令、控制流和反编译。两者的边界不能颠倒。函数重命名只是推断，交叉引用和指令地址才是证据。

对于 Geomagic 这类大型商业 CAD 软件，更合理的顺序是：

1. 优先使用软件已有的脚本或自动化接口，建立稳定的输入输出实验；
2. 用 Detect It Easy 区分原生、.NET 和第三方模块；
3. 用 Ghidra 与 ReVa 从导出符号、RTTI、字符串和调用图定位阶段边界；
4. 只对已经缩小范围的函数使用 x64dbg 或 Frida 做单变量动态差分；
5. 将结论分成静态确认、动态确认、推断和否定，不把反编译伪代码称为“恢复出的源码”。

逆向 MCP 最适合减少重复操作和维护分析上下文，不适合替代实验设计，也不应被用来绕过许可证、激活或反篡改机制。

## 这次部署留下的经验

- MCP 安装成功不等于后端可用，必须做真实二进制验收；
- Ghidra 项目插件和 Code Browser 插件是两个独立启用点；
- “设置窗口里找不到选项”可能是窗口层级错误，不一定是插件未加载；
- JDK 可以只服务 Ghidra，不必改变整台机器的 Java；
- 脚本执行能力应按需开启，不能因为监听 localhost 就忽略它；
- 静态分析、托管反编译、动态调试和运行时插桩应由不同工具承担；
- 测试写入必须可撤销，分析结论必须能回到地址、调用关系和二进制哈希。

最终得到的不是“一键逆向”按钮，而是一条可复现的调查链路。这比工具数量更重要。

## 参考资料

- [Ghidra 12.1.2 发布页](https://github.com/NationalSecurityAgency/ghidra/releases/tag/Ghidra_12.1.2_build)
- [ReVa 项目与安装说明](https://github.com/cyberkaida/reverse-engineering-assistant)
- [ReVa 7.3.0 发布说明](https://github.com/cyberkaida/reverse-engineering-assistant/releases/tag/v7.3.0)
- [IDA Pro MCP 前置要求](https://github.com/mrexodia/ida-pro-mcp#prerequisites)
- [Frida 安装与快速入门](https://frida.re/docs/installation/)
- [x64dbg](https://github.com/x64dbg/x64dbg)
- [Detect It Easy](https://github.com/horsicq/Detect-It-Easy)
- [ILSpy](https://github.com/icsharpcode/ILSpy)
- [System Informer](https://github.com/winsiderss/systeminformer)
