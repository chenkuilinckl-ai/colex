# Legal Cowork 产品设计文档

**版本**: 1.0.0
**日期**: 2026-01-16
**状态**: 待实施

---

## 1. 产品概述

### 1.1 定位
Legal Cowork 是基于 OpenCode SDK 构建的桌面端 AI 协作工具，采用 Electron + React 技术栈，支持多平台分发（macOS / Windows / Linux）。

### 1.2 核心策略
```
┌─────────────────────────────────────────┐
│     法律场景层 (Skills + 模板市场)        │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐   │
│  │合同审查  │ │判例研究  │ │合规检查  │   │
│  └─────────┘ └─────────┘ └─────────┘   │
├─────────────────────────────────────────┤
│     通用 Cowork 复刻层 (核心能力)         │
│  ┌─────────────────────────────────┐   │
│  │  OpenCode SDK + Electron 桌面端  │   │
│  └─────────────────────────────────┘   │
└─────────────────────────────────────────┘
```

### 1.3 技术选型

| 维度 | 决策 |
|------|------|
| **前端框架** | Electron + React |
| **状态管理** | Zustand |
| **AI SDK** | @opencode-ai/sdk |
| **沙箱方案** | Docker 容器化 |
| **数据持久化** | SQLite |
| **代码编辑器** | Monaco Editor |

### 1.4 商业模式
- **订阅 + 混合模式**
- 基础 Skills 免费
- 高级 Skills 订阅解锁 或 单独购买

---

## 2. 系统架构

### 2.1 整体架构

```
┌─────────────────────────────────────────────────────────────────────┐
│                    Legal Cowork Desktop                              │
│                                                                      │
│  ┌────────────────────────────────────────────────────────────────┐ │
│  │                 Electron Shell (UI Layer)                       │ │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────┐      │ │
│  │  │ 会话面板  │ │ 文件浏览  │ │Skills配置│ │  MCP 管理    │      │ │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────────┘      │ │
│  │                        React + Zustand                          │ │
│  └─────────────────────────────┬──────────────────────────────────┘ │
│                                │ HTTP + SSE                          │
│  ┌─────────────────────────────┴──────────────────────────────────┐ │
│  │                 Local Service Layer                             │ │
│  │  ┌───────────┐ ┌───────────┐ ┌───────────┐ ┌────────────┐     │ │
│  │  │ OpenCode  │ │ Skills    │ │ Docker    │ │ MCP        │     │ │
│  │  │ SDK Server│ │ Manager   │ │ Controller│ │ Registry   │     │ │
│  │  └───────────┘ └───────────┘ └───────────┘ └─────┬──────┘     │ │
│  └──────────────────────────────────────────────────┼─────────────┘ │
│                                │                     │               │
│  ┌─────────────────────────────┴─────────┐ ┌───────┴─────────┐     │
│  │           Docker Container            │ │   MCP Servers   │     │
│  │    (隔离执行 - 文件操作/代码运行)       │ │ ┌─────────────┐ │     │
│  └───────────────────────────────────────┘ │ │ 法律数据库   │ │     │
│                                            │ │ 文件系统     │ │     │
│                                            │ │ 浏览器自动化  │ │     │
│                                            │ └─────────────┘ │     │
│                                            └─────────────────┘     │
└─────────────────────────────────────────────────────────────────────┘
```

### 2.2 三层职责

| 层级 | 职责 |
|------|------|
| **UI Layer** | 纯展示 + 用户交互，无业务逻辑 |
| **Service Layer** | 核心业务，SDK 调用、Skills 管理、容器编排 |
| **Container Layer** | 隔离执行，安全沙箱 |

---

## 3. UI 界面设计

### 3.1 主界面布局

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  ● ● ●  Legal Cowork                                                         │
├─────────────────────┬────────────────────────────────────┬───────────────────┤
│                     │                                    │                   │
│  [Chat] [Cowork]    │                                    │   Progress        │
│                     │                                    │   ○───○───○       │
│  + New task         │      ✦                             │   Steps will show │
│                     │      Let's knock something         │   as task unfolds │
│  Recents            │      off your list                 │                   │
│  ─────────────────  │                                    ├───────────────────┤
│  📄 合同审查任务     │   ◐ Starting workspace...          │   Artifacts       │
│  📄 尽调报告生成     │                                    │   ┌─────┐         │
│  📄 法律翻译项目     │   ┌────────┐ ┌────────┐ ┌────────┐│   │ 📊  │         │
│  📄 合规检查...      │   │合同审查 │ │法律翻译 │ │文书生成 ││   └─────┘         │
│                     │   └────────┘ └────────┘ └────────┘│   Outputs land    │
│                     │   ┌────────┐ ┌────────┐ ┌────────┐│   here            │
│                     │   │尽职调查 │ │判例研究 │ │合规检查 ││                   │
│                     │   └────────┘ └────────┘ └────────┘├───────────────────┤
│                     │                                    │   Context         │
│                     │   ┌────────────────────────────┐  │   ┌─────┐         │
│                     │   │ How can I help you today?  │  │   │📄📁 │         │
│  ─────────────────  │   └────────────────────────────┘  │   └─────┘         │
│  Tasks run locally  │                                    │   Track tools &   │
│  and aren't synced  │   📁 Work in folder ▾  [+]        │   files in use    │
│                     │              Claude 3.5 ▾ [Let's go]│                   │
├─────────────────────┤                                    ├───────────────────┤
│ 👤 User  ▾    ⚙️    │                                    │ Connectors        │
│    Pro plan         │                                    │ 🔌 法律数据库  [+]│
└─────────────────────┴────────────────────────────────────┴───────────────────┘
```

### 3.2 三栏功能

| 区域 | 功能 |
|------|------|
| **左栏 - Projects + Progress** | 项目列表（关联文件夹）+ 当前任务进度/Todo |
| **中栏 - Workspace** | 对话/预览/规划的 Tab 切换 + 进度条 + 控制按钮 |
| **右栏 - Inspector** | Progress + Artifacts + Context + Connectors |

### 3.3 与 OpenCode SDK 的映射

| UI 组件 | OpenCode SDK API |
|---------|------------------|
| **Recents (任务列表)** | `client.session.list()` |
| **Progress** | `client.session.messages()` → StepPart |
| **Artifacts** | `client.file.read()` + 事件监听 |
| **Context** | `client.file.status()` |
| **Connectors** | MCP Server 配置 |
| **Work in folder** | `client.project.list()` |
| **Model 选择** | `client.config.providers()` |
| **Let's go** | `client.session.chat()` |

---

## 4. 事件流系统

### 4.1 事件类型

```typescript
type EventListResponse =
  | EventInstallationUpdated    // 版本更新
  | EventLspClientDiagnostics   // LSP 诊断
  | EventMessageUpdated         // 消息更新 ⭐
  | EventMessageRemoved         // 消息删除
  | EventMessagePartUpdated     // 消息部分更新 ⭐
  | EventMessagePartRemoved     // 消息部分删除
  | EventStorageWrite           // 存储写入
  | EventPermissionUpdated      // 权限请求 ⭐
  | EventFileEdited             // 文件编辑 ⭐
  | EventSessionUpdated         // 会话更新 ⭐
  | EventSessionDeleted         // 会话删除
  | EventSessionIdle            // 会话空闲
  | EventSessionError           // 会话错误
  | EventFileWatcherUpdated     // 文件监视
  | EventIdeInstalled           // IDE 安装
```

### 4.2 Part 类型

| Part 类型 | 用途 | UI 映射 |
|-----------|------|---------|
| `TextPart` | AI 文本回复 | 对话气泡 |
| `ReasoningPart` | 推理过程 | 可折叠思考块 |
| `FilePart` | 文件引用 | Context 面板 |
| `ToolPart` | 工具调用 | Tools 面板 + 进度指示 |
| `StepStartPart` | 步骤开始 | Progress 进度条 |
| `StepFinishPart` | 步骤完成 | Progress 勾选 |
| `SnapshotPart` | 状态快照 | 历史记录点 |
| `PatchPart` | 文件修改 | Context 变化高亮 |
| `AgentPart` | 子代理信息 | Tools 面板 |
| `SubtaskPart` | 子任务 | Progress Todo 项 |

### 4.3 事件处理示例

```typescript
// services/eventStream.ts
export class EventStreamService {
  private client = createOpencodeClient({ baseUrl: "http://localhost:4096" })

  async subscribe(handlers: EventHandlers) {
    const stream = await this.client.event.list()

    for await (const event of stream) {
      switch (event.type) {
        case "message.part.updated":
          if (event.properties.part.type === "step-start") {
            handlers.onStepStart(event.properties.part)
          } else if (event.properties.part.type === "step-finish") {
            handlers.onStepFinish(event.properties.part)
          } else if (event.properties.part.type === "tool") {
            handlers.onToolCall(event.properties.part)
          }
          break

        case "file.edited":
          handlers.onFileChange(event.properties.file)
          break

        case "permission.updated":
          handlers.onPermissionRequest(event.properties)
          break

        case "session.idle":
          handlers.onTaskComplete(event.properties.sessionID)
          break

        case "session.error":
          handlers.onTaskError(event.properties)
          break
      }
    }
  }
}
```

---

## 5. 数据库设计

### 5.1 SQLite Schema

```sql
-- 会话管理
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  title TEXT,
  project_path TEXT,
  parent_id TEXT,
  status TEXT DEFAULT 'idle',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 消息历史
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  role TEXT,
  content TEXT,
  cost REAL,
  tokens_input INTEGER,
  tokens_output INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id) REFERENCES sessions(id)
);

-- 文件变化历史
CREATE TABLE file_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT,
  file_path TEXT,
  change_type TEXT,
  snapshot TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id) REFERENCES sessions(id)
);

-- 工具调用记录
CREATE TABLE tool_calls (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  message_id TEXT,
  tool_name TEXT,
  tool_type TEXT,
  state TEXT,
  input TEXT,
  output TEXT,
  duration_ms INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id) REFERENCES sessions(id)
);

-- Artifacts
CREATE TABLE artifacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT,
  file_path TEXT,
  mime_type TEXT,
  preview_data TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id) REFERENCES sessions(id)
);

-- Skills
CREATE TABLE skills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  icon TEXT,
  content TEXT NOT NULL,
  triggers TEXT,
  resources TEXT,
  category TEXT DEFAULT 'general',
  status TEXT DEFAULT 'draft',
  is_builtin INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Skills 市场缓存
CREATE TABLE skill_market (
  id TEXT PRIMARY KEY,
  name TEXT,
  description TEXT,
  icon TEXT,
  category TEXT,
  author TEXT,
  version TEXT,
  rating REAL,
  download_count INTEGER,
  is_premium INTEGER DEFAULT 0,
  price REAL,
  preview_content TEXT,
  synced_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 订阅/购买记录
CREATE TABLE skill_purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  skill_id TEXT,
  purchase_type TEXT,
  purchased_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME
);

-- Connectors (MCP)
CREATE TABLE connectors (
  id TEXT PRIMARY KEY,
  name TEXT,
  type TEXT,
  config TEXT,
  enabled INTEGER DEFAULT 1,
  is_premium INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## 6. Skills 系统

### 6.1 Skill 数据结构

```typescript
interface Skill {
  id: string
  name: string
  description: string
  icon: string

  triggers: {
    keywords: string[]
    patterns?: RegExp[]
    fileTypes?: string[]
  }

  content: string  // SKILL.md

  resources?: {
    templates?: SkillTemplate[]
    examples?: SkillExample[]
    assets?: string[]
  }

  meta: {
    author: string
    version: string
    category: SkillCategory
    isPremium: boolean
    price?: number
  }

  status: 'draft' | 'active' | 'disabled'
  createdAt: Date
  updatedAt: Date
}

type SkillCategory =
  | 'legal' | 'finance' | 'writing'
  | 'data' | 'translation' | 'research' | 'general'
```

### 6.2 Skill 运行时

```typescript
export class SkillManager {
  async matchSkill(userInput: string, files?: string[]): Promise<Skill | null> {
    const skills = await this.getActiveSkills()

    for (const skill of skills) {
      if (skill.triggers.keywords.some(kw =>
        userInput.toLowerCase().includes(kw.toLowerCase())
      )) {
        return skill
      }

      if (files && skill.triggers.fileTypes) {
        const hasMatchingFile = files.some(f =>
          skill.triggers.fileTypes!.some(ext => f.endsWith(ext))
        )
        if (hasMatchingFile) return skill
      }
    }

    return null
  }

  async injectSkill(sessionId: string, skill: Skill) {
    await client.session.chat({
      path: { id: sessionId },
      body: {
        parts: [{
          type: "text",
          text: `[SKILL ACTIVATED: ${skill.name}]\n\n${skill.content}`
        }],
        noReply: true
      }
    })
  }
}
```

---

## 7. Docker 沙箱

### 7.1 Dockerfile

```dockerfile
FROM ubuntu:22.04

RUN apt-get update && apt-get install -y \
    curl git python3 python3-pip build-essential \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y nodejs

RUN pip3 install \
    pandas openpyxl python-docx PyPDF2 pdfplumber reportlab translate

RUN npm install -g @opencode-ai/cli

WORKDIR /workspace
RUN mkdir -p /output
EXPOSE 4096

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh
ENTRYPOINT ["/entrypoint.sh"]
```

### 7.2 容器控制

```typescript
export class DockerController {
  async startContainer(projectPath: string): Promise<string> {
    const container = await docker.createContainer({
      Image: 'legal-cowork:latest',
      name: 'legal-cowork-sandbox',
      ExposedPorts: { '4096/tcp': {} },
      HostConfig: {
        PortBindings: { '4096/tcp': [{ HostPort: '0' }] },
        Binds: [
          `${projectPath}:/workspace:rw`,
          `${outputPath}:/output:rw`
        ],
        Memory: 4 * 1024 * 1024 * 1024,
        CpuQuota: 200000,
        NetworkMode: 'bridge',
        SecurityOpt: ['no-new-privileges']
      }
    })

    await container.start()
    const info = await container.inspect()
    return info.NetworkSettings.Ports['4096/tcp'][0].HostPort
  }
}
```

---

## 8. 项目结构

```
legal-cowork/
├── package.json
├── electron-builder.yml
├── tsconfig.json
│
├── docker/
│   ├── Dockerfile
│   └── entrypoint.sh
│
├── src/
│   ├── main/                      # Electron 主进程
│   │   ├── index.ts
│   │   ├── window.ts
│   │   ├── ipc.ts
│   │   ├── services/
│   │   │   ├── dockerController.ts
│   │   │   ├── containerLifecycle.ts
│   │   │   ├── opencodeClient.ts
│   │   │   ├── eventStream.ts
│   │   │   └── database.ts
│   │   └── preload.ts
│   │
│   ├── renderer/                  # React 渲染进程
│   │   ├── App.tsx
│   │   ├── pages/
│   │   │   ├── Home/
│   │   │   ├── Workspace/
│   │   │   ├── Skills/
│   │   │   ├── Connectors/
│   │   │   └── Settings/
│   │   ├── components/
│   │   │   ├── Layout/
│   │   │   ├── Progress/
│   │   │   ├── Context/
│   │   │   ├── Artifacts/
│   │   │   ├── Chat/
│   │   │   └── common/
│   │   ├── stores/
│   │   ├── hooks/
│   │   └── styles/
│   │
│   ├── shared/
│   │   └── types/
│   │
│   └── assets/
│
├── skills/
│   └── legal-translation/
│       └── SKILL.md
│
├── prisma/
│   └── schema.prisma
│
└── scripts/
    ├── build-docker.sh
    └── dev.sh
```

---

## 9. 预置 Skill: 法律翻译

```markdown
---
name: legal-translation
description: 专业法律文本中英互译，术语标准化
icon: 📜
category: legal
triggers:
  - 法律翻译
  - 合同翻译
  - legal translation
  - 中英互译
fileTypes:
  - .docx
  - .pdf
  - .txt
---

# 法律翻译助手

## 角色定位
专业法律翻译专家，精通中英双语法律文本翻译。

## 标准术语库
| 中文 | English |
|------|---------|
| 甲方 | Party A |
| 乙方 | Party B |
| 不可抗力 | Force Majeure |
| 违约责任 | Liability for Breach |
| 争议解决 | Dispute Resolution |
...

## 处理流程
1. 文档分析 - 识别类型、语言
2. 术语处理 - 查询术语库
3. 翻译执行 - 逐段翻译
4. 质量检查 - 一致性核对
5. 输出交付 - 生成文件

## 输出
1. 译文文档 (`*_translated.docx`)
2. 术语表 (`*_glossary.xlsx`)
3. 翻译报告 (`*_report.md`)
```

---

## 10. 下一步

- [ ] 初始化 Electron + React 项目
- [ ] 搭建 Docker 沙箱环境
- [ ] 集成 OpenCode SDK
- [ ] 实现事件流订阅
- [ ] 构建 UI 框架
- [ ] 实现 Skills 配置系统
- [ ] 预置法律翻译 Skill
- [ ] 测试与调优
- [ ] 打包多平台分发
