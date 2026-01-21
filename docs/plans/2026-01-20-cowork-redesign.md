# Legal Cowork 2.0 完整重构设计方案

**设计日期**：2026-01-20
**版本**：2.0
**状态**：设计完成，待实施

---

## 目录

1. [设计目标](#设计目标)
2. [整体架构](#整体架构)
3. [核心系统设计](#核心系统设计)
4. [数据模型](#数据模型)
5. [前端架构](#前端架构)
6. [配置系统](#配置系统)
7. [性能优化](#性能优化)
8. [容错机制](#容错机制)
9. [技术栈](#技术栈)
10. [实施路线图](#实施路线图)

---

## 设计目标

Legal Cowork 2.0 旨在打造一个科学、强大的 AI 协作框架，实现以下核心能力：

### 核心需求

1. **多会话支持** - 同时运行多个独立对话会话，互不干扰
2. **会话持久化** - 容器重启后能继续之前的对话，不丢失上下文
3. **多项目管理** - 能同时管理多个项目，快速切换
4. **增强文件管理** - 强大的文件浏览、预览、历史追踪功能
5. **Agent 编排** - 配置多个专业 Agent 协同工作
6. **灵活配置** - 所有能力支持全局和项目级配置

### 设计原则

- **安全优先**：使用 Docker 隔离 OpenCode 运行环境
- **数据可靠**：双层存储（本地数据库 + Docker 会话数据）
- **性能优化**：智能实例管理，资源按需分配
- **用户友好**：多标签界面，实时同步，智能恢复

---

## 整体架构

### 架构分层

```
┌─────────────────────────────────────────────────────────┐
│  前端层 (Renderer Process - React + Zustand)            │
│  - 多标签页工作区                                         │
│  - 实时消息流                                            │
│  - 文件管理 UI                                           │
│  - 配置管理界面                                          │
└─────────────┬───────────────────────────────────────────┘
              │ IPC (window.electronAPI)
┌─────────────▼───────────────────────────────────────────┐
│  实例管理层 (Main Process - Electron)                    │
│  - InstanceManager: 管理 Docker 实例池                   │
│  - SessionManager: 会话生命周期管理                      │
│  - ProjectManager: 项目工作区管理                        │
│  - EventBus: 实时事件分发                                │
│  - HealthMonitor: 健康检查与自动恢复                     │
└─────────────┬───────────────────────────────────────────┘
              │ Docker API / HTTP
┌─────────────▼───────────────────────────────────────────┐
│  Docker 容器层 (OpenCode 实例)                           │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │ 主实例 :3000 │  │ 子实例 :3001 │  │ 子实例 :3002 │  │
│  │ (快速会话)   │  │ (项目 A)     │  │ (法律 Agent) │  │
│  │              │  │              │  │              │  │
│  │ OpenCode     │  │ OpenCode     │  │ OpenCode     │  │
│  │ 会话数据     │  │ 会话数据     │  │ 会话数据     │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  │
└─────────────┬───────────────────────────────────────────┘
              │
┌─────────────▼───────────────────────────────────────────┐
│  持久化层 (SQLite + Docker Volumes)                      │
│  - 本地数据库: 元数据、索引、配置                         │
│  - Docker Volumes: OpenCode 会话数据、文件                │
└─────────────────────────────────────────────────────────┘
```

### 混合实例架构

**设计理念**：单主实例 + 按需子实例

- **主实例**（端口 3000）
  - 常驻运行，处理快速问答
  - 轻量级会话，无项目绑定
  - 资源消耗低，响应快速

- **子实例**（端口 3001-3010）
  - 按需启动，绑定特定项目或 Agent
  - 独立隔离，互不干扰
  - 空闲 30 分钟后自动回收

**路由策略**：
- 快速会话 → 主实例（共享）
- 项目会话 → 项目专属子实例（同一项目共享）
- Agent 会话 → Agent 专属子实例（独立）

---

## 核心系统设计

### 1. 实例管理系统 (InstanceManager)

#### 职责

- 管理 Docker 容器生命周期
- 维护实例池（1 主 + N 子）
- 智能路由会话到合适实例
- 健康检查与自动恢复

#### 核心接口

```typescript
class InstanceManager {
  // 启动主实例
  async start(): Promise<void>

  // 获取或创建实例（根据会话类型）
  async getOrCreateInstance(session: Session): Promise<OpenCodeInstance>

  // 停止实例
  async stopInstance(instanceId: string): Promise<void>

  // 重启实例
  async restartInstance(instanceId: string): Promise<void>

  // 查找可用端口
  findAvailablePort(start: number, end: number): number

  // 清理空闲实例
  async cleanup(): Promise<void>
}
```

#### Docker 容器配置

```typescript
interface DockerInstanceConfig {
  name: string                      // 容器名称
  port: number                      // 映射端口
  type: 'primary' | 'secondary'     // 实例类型
  workdir: string                   // 工作目录（主机路径）

  // 挂载卷
  volumes: {
    project: string                 // /project（项目文件）
    output: string                  // /output（产出文件）
    sessions: string                // /sessions（会话数据持久化）
  }

  // 资源限制
  resources: {
    memory: string                  // 内存限制（如 '2g'）
    cpus: string                    // CPU 限制（如 '2.0'）
    pidsLimit: number               // 进程数限制
  }

  // MCP 配置
  mcpServers?: string[]             // 启用的 MCP 服务器

  // Agent 配置
  agentConfig?: AgentPreset         // 预设 Agent
}
```

#### 启动流程

```bash
# 主实例启动命令
docker run -d \
  --name legal-cowork-primary \
  --memory 2g \
  --cpus 2.0 \
  -p 3000:3000 \
  -v ~/.legal-cowork/primary/sessions:/sessions \
  -v ~/.legal-cowork/primary/output:/output \
  opencode:latest

# 项目子实例启动命令
docker run -d \
  --name legal-cowork-project-abc123 \
  --memory 2g \
  --cpus 2.0 \
  -p 3001:3000 \
  -v ~/Desktop/my-project:/project \
  -v ~/.legal-cowork/instances/abc123/sessions:/sessions \
  -v ~/Desktop/my-project/outfile:/output \
  opencode:latest
```

---

### 2. 会话管理系统 (SessionManager)

#### 会话类型

```typescript
type SessionType =
  | 'quick'      // 快速会话：简单问答，共享主实例
  | 'project'    // 项目会话：绑定特定项目，独立子实例
  | 'agent'      // Agent 会话：专业 Agent，独立子实例
```

#### 会话数据模型

```typescript
interface Session {
  // 基本信息
  id: string                        // 本地会话 ID
  title: string
  type: SessionType

  // 实例映射
  instanceId: string                // 当前使用的实例 ID
  opencodeSessionId: string         // OpenCode 原生会话 ID

  // 项目关联
  projectId?: string                // 所属项目 ID
  projectPath?: string              // 项目根目录

  // Agent 配置
  agentConfig?: {
    presetId: string                // Agent 预设 ID
    name: string
    model: string
    systemPrompt: string
    temperature: number
    tools: string[]
  }

  // 权限
  permission?: PermissionRuleset    // 工具权限规则

  // 元数据
  status: 'active' | 'idle' | 'archived'
  createdAt: number
  updatedAt: number
  lastActiveAt: number
}
```

#### 创建流程

```typescript
async function createSession(params: CreateSessionParams): Promise<Session> {
  // 1. 数据库创建会话记录
  const session = await db.createSession({
    id: generateId(),
    title: params.title || generateTitle(),
    type: params.type,
    projectId: params.projectId,
    projectPath: params.projectPath,
    agentConfig: params.agentConfig,
    status: 'active',
    createdAt: Date.now(),
    updatedAt: Date.now()
  })

  // 2. 分配/创建实例
  const instance = await instanceManager.getOrCreateInstance(session)

  // 3. 在 OpenCode 中创建会话
  const opencodeSession = await instance.api.post('/session', {
    title: session.title,
    permission: session.permission
  })

  // 4. 更新映射关系
  await db.updateSession(session.id, {
    instanceId: instance.id,
    opencodeSessionId: opencodeSession.id
  })

  return session
}
```

---

### 3. 会话持久化与恢复

#### 双层存储策略

**层 1：本地数据库（SQLite）- 元数据**
- 会话基本信息
- 消息索引（messageId, role, timestamp）
- 工具调用记录
- 文件变更记录
- 实例映射关系

**层 2：Docker Volume - 完整会话数据**
- OpenCode 原生会话数据（上下文窗口）
- 完整消息历史
- 临时文件、缓存

**优势**：
- 本地数据库快速查询和索引
- Docker Volume 数据随容器持久化
- 应用重启不丢失会话状态

#### 恢复机制

```typescript
class SessionRecovery {
  async resumeSession(sessionId: string): Promise<void> {
    // 1. 从数据库加载会话元数据
    const session = await db.getSession(sessionId)

    // 2. 启动或连接到对应实例
    const instance = await instanceManager.getOrCreateInstance(session)

    // 3. 检查 OpenCode 会话是否存在（Docker Volume 中）
    let opencodeSession
    try {
      opencodeSession = await instance.api.get(
        `/session/${session.opencodeSessionId}`
      )
    } catch (err) {
      // 会话丢失，从本地数据重建
      opencodeSession = await this.rebuildSession(instance, session)
    }

    // 4. 同步消息历史到前端
    const messages = await instance.api.get(
      `/session/${opencodeSession.id}/message`
    )

    // 5. 更新本地索引
    await db.syncMessages(sessionId, messages)

    // 6. 恢复 UI 状态
    tabStore.createTab(session)
  }

  // 从本地数据重建 OpenCode 会话
  async rebuildSession(instance: OpenCodeInstance, session: Session) {
    const newSession = await instance.api.post('/session', {
      title: session.title
    })

    // 重放历史消息（恢复上下文）
    const localMessages = await db.getMessages(session.id)
    for (const msg of localMessages.filter(m => m.role === 'user')) {
      await instance.api.post(`/session/${newSession.id}/message`, {
        content: msg.content
      })
    }

    // 更新本地记录
    await db.updateSession(session.id, {
      opencodeSessionId: newSession.id
    })

    return newSession
  }
}
```

---

### 4. 多项目管理系统

#### 项目数据模型

```typescript
interface Project {
  id: string                        // OpenCode project ID
  name: string
  path: string                      // 绝对路径

  // UI
  icon?: { url: string, color: string }

  // 项目级配置（覆盖全局配置）
  config: {
    defaultAgent?: string           // 默认 Agent 预设 ID
    mcpServers?: string[]           // 启用的 MCP 服务器
    providers?: Record<string, any> // Provider 配置覆盖
    permission?: PermissionRuleset  // 权限规则覆盖
  }

  // 专属实例（可选）
  instanceId?: string               // 如果分配了专属实例

  // 统计
  sessionCount: number
  lastActiveAt: number
  createdAt: number
}
```

#### 项目级配置继承

```typescript
// 配置合并策略
function getMergedConfig(projectId: string): Config {
  const globalConfig = configStore.getGlobalConfig()
  const project = projectStore.getProject(projectId)

  return {
    ...globalConfig,
    ...project.config,  // 项目配置覆盖全局

    // 数组配置：合并而非覆盖
    mcpServers: [
      ...globalConfig.mcpServers,
      ...(project.config.mcpServers || [])
    ],

    // 对象配置：深度合并
    providers: {
      ...globalConfig.providers,
      ...project.config.providers
    }
  }
}
```

#### 项目切换流程

```typescript
async function switchProject(projectId: string): Promise<void> {
  const project = await projectStore.getProject(projectId)

  // 1. 更新工作目录上下文
  await configStore.setCurrentProject(projectId)

  // 2. 启动/连接到项目专属实例（如果有）
  if (project.instanceId) {
    const instance = instanceManager.getInstance(project.instanceId)
    if (!instance || instance.status !== 'running') {
      // 启动实例
      project.instanceId = await instanceManager.createInstance({
        type: 'secondary',
        workdir: project.path,
        port: instanceManager.findAvailablePort(),
        mcpServers: project.config.mcpServers
      })
    }
  }

  // 3. 加载该项目的会话列表
  const sessions = await db.getSessionsByProject(projectId)

  // 4. 更新前端状态
  projectStore.setActiveProject(projectId)
  sessionStore.setSessions(sessions)

  // 5. 刷新文件树
  await fileStore.loadFileTree(project.instanceId || 'primary', project.path)
}
```

---

### 5. 配置系统架构

#### 配置层级

```
全局配置 (Global Config)
├── 应用设置（主题、日志级别）
├── 默认模型（大模型、小模型）
├── Provider 配置（API Keys、OAuth）
├── MCP 服务器（全局可用）
├── Agent 预设（全局预设库）
└── 权限规则（全局默认权限）

项目配置 (Project Config)
├── 默认 Agent（覆盖全局）
├── MCP 服务器（追加或覆盖）
├── Provider 配置（覆盖）
└── 权限规则（覆盖）

会话配置 (Session Config)
├── Agent 配置（单次会话）
└── 权限规则（单次会话）
```

#### 配置优先级

```
会话配置 > 项目配置 > 全局配置 > 默认值
```

#### 配置数据结构

```typescript
interface GlobalConfig {
  // 应用设置
  theme: 'light' | 'dark' | 'auto'
  logLevel: 'debug' | 'info' | 'warn' | 'error'

  // 模型配置
  defaultModel: string              // "anthropic/claude-3-opus"
  defaultSmallModel: string         // "openai/gpt-4o-mini"

  // Provider 配置
  providers: {
    [providerId: string]: {
      apiKey?: string
      baseUrl?: string
      defaultModel?: string
      enabled: boolean
    }
  }

  // MCP 服务器
  mcpServers: MCPServerConfig[]

  // Agent 预设
  agentPresets: AgentPreset[]

  // 权限规则
  defaultPermission: PermissionRuleset

  // 实验性功能
  experimental: {
    telemetry?: boolean
    batchTool?: boolean
  }
}

interface ProjectConfig {
  // 覆盖全局配置
  defaultAgent?: string             // Agent 预设 ID
  mcpServers?: string[]             // MCP 服务器名称列表
  providers?: Record<string, any>   // Provider 配置覆盖
  permission?: PermissionRuleset    // 权限规则覆盖
}
```

#### MCP 配置支持

```typescript
interface MCPServerConfig {
  id: string
  name: string
  enabled: boolean

  // 本地 MCP
  type: 'local' | 'remote'

  // 本地配置
  command?: string[]                // ["node", "mcp-server.js"]
  environment?: Record<string, string>

  // 远程配置
  url?: string
  headers?: Record<string, string>
  oauth?: {
    clientId?: string
    clientSecret?: string
    scope?: string
  }

  // 通用
  timeout?: number                  // 超时时间（毫秒）
}

// 全局 MCP 服务器列表
const globalMCPServers: MCPServerConfig[] = [
  {
    id: 'filesystem',
    name: 'FileSystem Server',
    type: 'local',
    command: ['npx', '@modelcontextprotocol/server-filesystem', '.'],
    enabled: true
  },
  {
    id: 'legal-docs',
    name: 'Legal Docs API',
    type: 'remote',
    url: 'https://legal-docs-api.example.com',
    oauth: { scope: 'read' },
    enabled: false
  }
]

// 项目级 MCP 配置（追加）
const projectMCPServers: string[] = [
  'filesystem',      // 使用全局配置
  'legal-docs'       // 使用全局配置
]
```

#### Agent 预设配置

```typescript
interface AgentPreset {
  id: string
  name: string
  description?: string
  mode: 'primary' | 'subagent' | 'all'

  // 模型配置
  modelId: string
  providerId: string

  // AI 参数
  systemPrompt: string
  temperature: number
  topP: number
  maxSteps: number

  // UI
  color?: string
  hidden?: boolean

  // 权限
  permissionRules: PermissionRuleset
}

// 全局 Agent 预设库
const globalAgentPresets: AgentPreset[] = [
  {
    id: 'general',
    name: '通用助手',
    mode: 'primary',
    modelId: 'claude-3-opus',
    providerId: 'anthropic',
    systemPrompt: '你是一个帮助用户的通用 AI 助手...',
    temperature: 0.2,
    topP: 0.9,
    maxSteps: 8,
    permissionRules: { 'tool.*': 'allow' }
  },
  {
    id: 'legal-expert',
    name: '法律专家',
    mode: 'subagent',
    modelId: 'claude-3-opus',
    providerId: 'anthropic',
    systemPrompt: '你是一位专业的法律顾问，擅长合同审查和法律风险分析...',
    temperature: 0.1,
    topP: 0.9,
    maxSteps: 12,
    color: '#1E40AF',
    permissionRules: { 'tool.read': 'allow', 'tool.write': 'deny' }
  },
  {
    id: 'doc-writer',
    name: '文档写作',
    mode: 'subagent',
    modelId: 'gpt-4',
    providerId: 'openai',
    systemPrompt: '你是一位专业的技术文档写作者...',
    temperature: 0.7,
    topP: 0.95,
    maxSteps: 8,
    color: '#059669',
    permissionRules: { 'tool.write': 'allow' }
  }
]
```

---

### 6. Agent 编排系统

#### 编排配置

```typescript
interface AgentOrchestration {
  id: string
  name: string
  description: string
  mode: 'sequential' | 'parallel' | 'conditional'

  // Agent 步骤
  agents: AgentStep[]

  // 触发条件
  trigger?: {
    keywords?: string[]             // 关键词触发
    fileTypes?: string[]            // 文件类型触发
    manual?: boolean                // 手动触发
  }

  enabled: boolean
}

interface AgentStep {
  agentId: string                   // 引用 agent_presets.id
  role: string                      // 步骤说明

  // 输入输出
  input?: AgentInput
  output?: AgentOutput

  // 条件执行
  condition?: string                // JavaScript 表达式
}

interface AgentInput {
  from: string | string[]           // 变量名或变量数组
}

interface AgentOutput {
  key?: string                      // 输出变量名
  type?: 'variable' | 'file'
  path?: string                     // 如果 type === 'file'
}
```

#### 示例：法律文档分析流程

```typescript
const legalDocWorkflow: AgentOrchestration = {
  id: 'legal-doc-analysis',
  name: '法律文档分析流程',
  description: '自动分析合同文档，生成风险评估报告',
  mode: 'sequential',

  agents: [
    {
      agentId: 'general',
      role: '提取文档内容和关键信息',
      input: { from: 'userInput' },
      output: { key: 'documentContent' }
    },
    {
      agentId: 'legal-expert',
      role: '法律条款分析和风险评估',
      input: { from: 'documentContent' },
      output: { key: 'legalAnalysis' }
    },
    {
      agentId: 'doc-writer',
      role: '生成结构化分析报告',
      input: { from: ['documentContent', 'legalAnalysis'] },
      output: {
        type: 'file',
        path: '/output/legal-analysis-report.docx'
      }
    }
  ],

  trigger: {
    keywords: ['分析合同', '审查文档'],
    fileTypes: ['.pdf', '.docx'],
    manual: true
  },

  enabled: true
}
```

#### 编排引擎

```typescript
class AgentOrchestrator {
  async executeOrchestration(
    orchestration: AgentOrchestration,
    sessionId: string,
    initialInput: any
  ): Promise<OrchestrationResult> {

    const context = new Map<string, any>()
    context.set('userInput', initialInput)

    // 创建执行记录
    const executionId = await db.createOrchestrationExecution({
      orchestrationId: orchestration.id,
      sessionId,
      status: 'running',
      startedAt: Date.now()
    })

    try {
      if (orchestration.mode === 'sequential') {
        return await this.executeSequential(
          orchestration,
          sessionId,
          context,
          executionId
        )
      } else if (orchestration.mode === 'parallel') {
        return await this.executeParallel(
          orchestration,
          sessionId,
          context,
          executionId
        )
      }
    } catch (error) {
      await db.updateOrchestrationExecution(executionId, {
        status: 'failed',
        error: error.message,
        completedAt: Date.now()
      })
      throw error
    }
  }

  private async executeSequential(
    orchestration: AgentOrchestration,
    sessionId: string,
    context: Map<string, any>,
    executionId: string
  ): Promise<OrchestrationResult> {
    const results = []

    for (const step of orchestration.agents) {
      // 检查条件
      if (step.condition && !this.evaluateCondition(step.condition, context)) {
        continue
      }

      // 准备输入
      const input = this.prepareInput(step.input, context)

      // 执行 Agent
      const stepResult = await this.executeAgent(
        step.agentId,
        sessionId,
        input,
        step.role
      )

      // 保存输出到上下文
      if (step.output?.key) {
        context.set(step.output.key, stepResult.output)
      }

      results.push(stepResult)

      // 更新进度
      await db.updateOrchestrationExecution(executionId, {
        currentStep: results.length,
        results: JSON.stringify(results)
      })
    }

    await db.updateOrchestrationExecution(executionId, {
      status: 'completed',
      completedAt: Date.now()
    })

    return {
      executionId,
      results,
      finalOutput: context.get('finalOutput') || results[results.length - 1]
    }
  }
}
```

---

### 7. 文件管理增强

#### 文件管理三层架构

**Layer 1: 文件浏览器**
- 基于 OpenCode `/file` API 的项目文件树
- 实时显示文件变更状态（Git）
- 快速操作：预览、打开、添加到上下文

**Layer 2: 文件历史追踪**
- 每次 AI 修改自动记录到 `file_changes` 表
- 时间线视图（按会话、按文件过滤）
- Diff 预览（before/after）
- 一键回滚到任意历史版本

**Layer 3: 智能文件预览**
- 文本文件：语法高亮 + 行号
- PDF：内嵌 PDF.js 渲染
- 图片：直接显示
- 大文件：虚拟滚动 + 分段加载
- 支持全屏模式

#### 文件管理服务

```typescript
class FileManager {
  // 获取文件树（通过 OpenCode API）
  async getFileTree(instanceId: string, path?: string): Promise<FileNode[]> {
    const instance = instanceManager.getInstance(instanceId)
    return await instance.api.get('/file', { params: { path } })
  }

  // 获取文件变更状态（Git）
  async getFileStatus(instanceId: string): Promise<FileChange[]> {
    const instance = instanceManager.getInstance(instanceId)
    return await instance.api.get('/file/status')
  }

  // 读取文件内容（支持缓存）
  async readFile(instanceId: string, path: string): Promise<FileContent> {
    const cacheKey = `${instanceId}:${path}`

    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!
    }

    const instance = instanceManager.getInstance(instanceId)
    const content = await instance.api.get('/file/content', {
      params: { path }
    })

    this.cache.set(cacheKey, content, 60000) // 缓存 1 分钟
    return content
  }

  // 文件历史查询
  async getFileHistory(sessionId: string, filePath?: string) {
    return await db.query(`
      SELECT * FROM file_changes
      WHERE session_id = ? ${filePath ? 'AND file_path = ?' : ''}
      ORDER BY timestamp DESC
    `, filePath ? [sessionId, filePath] : [sessionId])
  }

  // 预览文件（根据类型返回适合的格式）
  async previewFile(instanceId: string, path: string) {
    const content = await this.readFile(instanceId, path)

    // 根据 MIME 类型处理
    if (content.mimeType?.startsWith('image/')) {
      return { type: 'image', data: content.content }
    }

    if (content.mimeType === 'application/pdf') {
      return { type: 'pdf', data: content.content }
    }

    // 默认文本预览（带语法高亮）
    const language = this.detectLanguage(path)
    return {
      type: 'text',
      content: content.content,
      language
    }
  }
}
```

---

### 8. 实时通信系统

#### 基于 OpenCode SSE 的事件总线

```typescript
class EventBus {
  private instanceConnections: Map<string, EventSource> = new Map()

  async connectToInstance(instanceId: string): Promise<void> {
    const instance = instanceManager.getInstance(instanceId)

    // 建立 SSE 连接到 OpenCode /event 端点
    const eventSource = new EventSource(`${instance.baseUrl}/event`)

    eventSource.onmessage = (event) => {
      const data = JSON.parse(event.data)
      this.handleEvent(instanceId, data)
    }

    eventSource.onerror = (error) => {
      console.error(`[EventBus] Instance ${instanceId} error:`, error)
      this.reconnect(instanceId)
    }

    this.instanceConnections.set(instanceId, eventSource)
  }

  private handleEvent(instanceId: string, event: BusEvent) {
    switch (event.type) {
      case 'session.status':
        this.handleSessionStatus(instanceId, event.properties)
        break

      case 'session.message':
        // 保存消息到数据库
        this.handleSessionMessage(instanceId, event.properties)
        break

      case 'tool.call':
        // 记录工具调用
        this.handleToolCall(instanceId, event.properties)
        break

      case 'file.changed':
        // 记录文件变更
        this.handleFileChanged(instanceId, event.properties)
        break

      case 'server.heartbeat':
        // 更新实例心跳
        this.updateInstanceHeartbeat(instanceId)
        break
    }
  }

  // 转发事件到前端
  private emit(eventType: string, data: any): void {
    BrowserWindow.getAllWindows().forEach(window => {
      window.webContents.send('event', { type: eventType, data })
    })
  }
}
```

---

### 9. 健康监控与容错

#### 实例健康检查

```typescript
class InstanceHealthMonitor {
  private healthCheckInterval = 10000  // 10秒
  private maxRetries = 3

  async startMonitoring(instanceId: string): Promise<void> {
    setInterval(async () => {
      const isHealthy = await this.checkHealth(instanceId)

      if (!isHealthy) {
        await this.handleUnhealthyInstance(instanceId)
      }
    }, this.healthCheckInterval)
  }

  private async checkHealth(instanceId: string): Promise<boolean> {
    const instance = instanceManager.getInstance(instanceId)

    try {
      const response = await axios.get(`${instance.baseUrl}/global/health`, {
        timeout: 5000
      })

      return response.data.healthy === true
    } catch (error) {
      return false
    }
  }

  private async handleUnhealthyInstance(instanceId: string): Promise<void> {
    console.warn(`[Health] Instance ${instanceId} unhealthy, restarting...`)

    // 标记状态
    await db.updateInstance(instanceId, { status: 'unhealthy' })

    // 尝试重启
    for (let i = 0; i < this.maxRetries; i++) {
      try {
        await instanceManager.restartInstance(instanceId)
        await this.waitForHealthy(instanceId, 30000)

        // 恢复会话
        await this.recoverSessions(instanceId)
        return
      } catch (error) {
        if (i === this.maxRetries - 1) {
          await db.updateInstance(instanceId, { status: 'failed' })
          this.notifyRenderer('instance:failed', { instanceId })
        }
      }
    }
  }

  private async recoverSessions(instanceId: string): Promise<void> {
    const sessions = await db.getSessionsByInstance(instanceId)

    for (const session of sessions) {
      await sessionRecovery.resumeSession(session.id)
    }
  }
}
```

#### 错误处理

```typescript
// API 调用重试机制
class ResilientAPIClient {
  private maxRetries = 3

  async request<T>(
    instance: OpenCodeInstance,
    config: AxiosRequestConfig
  ): Promise<T> {
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await axios({
          ...config,
          baseURL: instance.baseUrl,
          timeout: 30000
        })
        return response.data
      } catch (error: any) {
        if (!this.shouldRetry(error, attempt)) {
          throw error
        }

        // 指数退避
        const delay = Math.min(1000 * Math.pow(2, attempt), 10000)
        await this.sleep(delay)
      }
    }
  }
}
```

---

## 数据模型

### 完整数据库 Schema

```sql
-- ============================================
-- 核心表
-- ============================================

-- 会话表
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'quick',

  instance_id TEXT,
  opencode_session_id TEXT,

  project_id TEXT,
  project_path TEXT,

  agent_config TEXT,
  permission TEXT,

  status TEXT DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_active_at INTEGER,

  FOREIGN KEY (project_id) REFERENCES projects(id),
  FOREIGN KEY (instance_id) REFERENCES instances(id)
);

-- 消息表
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  message_id TEXT,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  parts TEXT,
  files TEXT,
  timestamp INTEGER NOT NULL,

  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

-- 项目表
CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL UNIQUE,
  icon_url TEXT,
  icon_color TEXT,

  -- 项目级配置（JSON）
  config TEXT,

  instance_id TEXT,
  session_count INTEGER DEFAULT 0,
  last_active_at INTEGER,
  created_at INTEGER NOT NULL,

  FOREIGN KEY (instance_id) REFERENCES instances(id)
);

-- 实例表
CREATE TABLE instances (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  port INTEGER NOT NULL,
  workdir TEXT NOT NULL,
  status TEXT NOT NULL,
  pid INTEGER,
  last_heartbeat INTEGER,
  session_count INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  stopped_at INTEGER
);

-- ============================================
-- 配置表
-- ============================================

-- Agent 预设表
CREATE TABLE agent_presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  mode TEXT DEFAULT 'subagent',
  model_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  system_prompt TEXT NOT NULL,
  temperature REAL DEFAULT 0.2,
  top_p REAL DEFAULT 0.9,
  max_steps INTEGER DEFAULT 8,
  color TEXT,
  hidden INTEGER DEFAULT 0,
  permission_rules TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER
);

-- MCP 服务器配置表
CREATE TABLE mcp_servers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,
  config TEXT NOT NULL,
  status TEXT,
  enabled INTEGER DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER
);

-- Agent 编排配置表
CREATE TABLE agent_orchestrations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  mode TEXT NOT NULL,
  agents TEXT NOT NULL,
  trigger TEXT,
  enabled INTEGER DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER
);

-- ============================================
-- 数据追踪表
-- ============================================

-- 文件变更表
CREATE TABLE file_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  operation TEXT NOT NULL,
  diff TEXT,
  before_content TEXT,
  after_content TEXT,
  timestamp INTEGER NOT NULL,

  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

-- 工具调用表
CREATE TABLE tool_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  message_id TEXT,
  tool_name TEXT NOT NULL,
  tool_input TEXT,
  tool_output TEXT,
  status TEXT,
  error TEXT,
  started_at INTEGER NOT NULL,
  completed_at INTEGER,

  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

-- 待办事项表
CREATE TABLE todos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  content TEXT NOT NULL,
  active_form TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  completed_at INTEGER,

  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

-- 容器文件表
CREATE TABLE container_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  directory TEXT NOT NULL,
  timestamp INTEGER NOT NULL,

  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

-- 产出文件表
CREATE TABLE outfiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  container_path TEXT NOT NULL,
  local_path TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  size INTEGER,
  timestamp INTEGER NOT NULL,

  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

-- 编排执行记录表
CREATE TABLE orchestration_executions (
  id TEXT PRIMARY KEY,
  orchestration_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  status TEXT NOT NULL,
  current_step INTEGER,
  results TEXT,
  error TEXT,
  started_at INTEGER NOT NULL,
  completed_at INTEGER,

  FOREIGN KEY (orchestration_id) REFERENCES agent_orchestrations(id),
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

-- ============================================
-- 索引优化
-- ============================================

CREATE INDEX idx_sessions_project ON sessions(project_id, last_active_at DESC);
CREATE INDEX idx_sessions_type ON sessions(type, status);
CREATE INDEX idx_sessions_instance ON sessions(instance_id);
CREATE INDEX idx_messages_session ON messages(session_id, timestamp DESC);
CREATE INDEX idx_file_changes_session ON file_changes(session_id, timestamp DESC);
CREATE INDEX idx_tool_calls_session ON tool_calls(session_id, started_at DESC);
CREATE INDEX idx_projects_active ON projects(last_active_at DESC);
CREATE INDEX idx_instances_status ON instances(status);
```

---

## 前端架构

### UI 布局

```
┌─────────────────────────────────────────────────────┐
│  顶部：标签栏 (TabBar)                                │
│  [快速会话] [项目A] [法律Agent] [+]  [项目: ▼]       │
└─────────────────────────────────────────────────────┘
│  主内容区：当前活动会话                               │
│  ┌─────────────┬───────────────────────────────────┐ │
│  │ 左侧边栏    │  中间：对话区                      │ │
│  │             │  ┌─────────────────────────────┐  │ │
│  │ Sessions    │  │  消息列表（虚拟滚动）        │  │ │
│  │ - 快速会话  │  │  ┌───────────────────────┐  │  │ │
│  │ - 项目会话  │  │  │ User: 分析这个合同    │  │  │ │
│  │             │  │  └───────────────────────┘  │  │ │
│  │ Files       │  │  ┌───────────────────────┐  │  │ │
│  │ - src/      │  │  │ AI: 好的，我来分析... │  │  │ │
│  │ - docs/     │  │  └───────────────────────┘  │  │ │
│  │             │  └─────────────────────────────┘  │ │
│  │ Context     │  输入框 [发送] [附件] [停止]      │ │
│  │ - Container │  ┌─────────────────────────────┐  │ │
│  │   Files     │  │ 启动编排: [法律文档分析] ▼  │  │ │
│  │ - Deliver   │  └─────────────────────────────┘  │ │
│  │   -ables    │                                    │ │
│  ├─────────────┼───────────────────────────────────┤ │
│  │             │  右侧栏：Inspector                │ │
│  │             │  - Container Files (5)            │ │
│  │             │  - Deliverables (2)               │ │
│  │             │  - Progress (Agent 2/3)           │ │
│  └─────────────┴───────────────────────────────────┘ │
│  底部：状态栏                                         │
│  [实例：主实例 3000] [Agent：法律专家] [状态：空闲]   │
└─────────────────────────────────────────────────────┘
```

### Zustand Store 架构

```typescript
// TabStore - 标签管理
interface TabStore {
  tabs: Tab[]
  activeTabId: string

  createTab: (session: Session) => void
  closeTab: (tabId: string) => void
  switchTab: (tabId: string) => void
}

// SessionStore - 会话管理
interface SessionStore {
  sessions: Map<string, Session>
  currentSessionId: string

  createSession: (params: CreateSessionParams) => Promise<Session>
  sendMessage: (sessionId: string, content: string) => Promise<void>
  loadMessages: (sessionId: string) => Promise<Message[]>
}

// ProjectStore - 项目管理
interface ProjectStore {
  projects: Map<string, Project>
  activeProjectId: string

  importProject: (path: string) => Promise<Project>
  switchProject: (projectId: string) => Promise<void>
  updateConfig: (projectId: string, config: Partial<ProjectConfig>) => Promise<void>
}

// ConfigStore - 配置管理
interface ConfigStore {
  globalConfig: GlobalConfig

  updateGlobalConfig: (config: Partial<GlobalConfig>) => Promise<void>
  getAgentPreset: (id: string) => AgentPreset | null
  saveAgentPreset: (preset: AgentPreset) => Promise<void>
}

// FileStore - 文件管理
interface FileStore {
  fileTree: FileNode[]
  selectedFile: string | null

  loadFileTree: (instanceId: string, path?: string) => Promise<void>
  previewFile: (path: string) => Promise<void>
  viewHistory: (path: string) => void
}
```

### 关键组件

```typescript
// 多标签页组件
<TabBar
  tabs={tabs}
  activeTabId={activeTabId}
  onSwitchTab={switchTab}
  onCloseTab={closeTab}
  onNewTab={createTab}
/>

// 消息列表（虚拟滚动）
<VirtualMessageList
  sessionId={sessionId}
  messages={messages}
  onRetry={retryMessage}
/>

// 文件树组件
<FileTree
  instanceId={instanceId}
  path={projectPath}
  onSelect={selectFile}
  onPreview={previewFile}
/>

// 编排面板
<OrchestrationPanel
  orchestrations={orchestrations}
  onExecute={executeOrchestration}
  onEdit={editOrchestration}
/>
```

---

## 性能优化

### 前端优化

1. **虚拟滚动** - 使用 react-window 处理大量消息
2. **消息分页** - 按需加载历史消息
3. **代码高亮懒加载** - 使用 React.lazy
4. **Web Worker** - 大文件 diff 计算
5. **缓存策略** - LRU 缓存文件内容

### 后端优化

1. **实例连接池** - 复用实例，减少启动开销
2. **数据库索引** - 优化查询性能
3. **批量操作** - 批量写入消息
4. **资源监控** - 内存使用监控与清理

### Docker 资源限制

```typescript
const DOCKER_RESOURCE_LIMITS = {
  memory: '2g',
  cpus: '2.0',
  pidsLimit: 100
}
```

---

## 技术栈

### 前端

- **框架**: React 18 + TypeScript 5
- **构建**: Vite 5
- **状态管理**: Zustand 4
- **UI 组件**: react-window, react-markdown, prismjs, react-pdf
- **样式**: TailwindCSS 3 + CSS Modules

### 后端 (Main Process)

- **运行时**: Electron 28 + Node.js 20
- **数据库**: better-sqlite3 9
- **HTTP**: axios 1.6, eventsource 2.0
- **进程管理**: child_process, tree-kill

### 开发工具

- **测试**: Vitest, Playwright, @testing-library/react
- **代码质量**: ESLint, Prettier, TypeScript
- **构建**: electron-builder, electron-vite

---

## 实施路线图

### 阶段 1：基础架构（2-3 周）

**Week 1-2: 核心重构**
- [ ] InstanceManager 实现（Docker 容器管理）
- [ ] 数据库 Schema 迁移
- [ ] SessionManager 重构（双层存储）
- [ ] EventBus 实现（SSE 连接）
- [ ] HealthMonitor 健康检查

**Week 3: 前端基础**
- [ ] TabStore 实现
- [ ] 多标签 UI
- [ ] 会话恢复机制
- [ ] 基础测试覆盖

### 阶段 2：项目与配置（1-2 周）

**Week 4: 项目管理**
- [ ] ProjectManager 实现
- [ ] 项目切换 UI
- [ ] 项目级配置
- [ ] 文件管理增强

**Week 5: 配置系统**
- [ ] Agent 预设 UI
- [ ] MCP 配置 UI（全局 + 项目级）
- [ ] Provider 管理
- [ ] 配置持久化

### 阶段 3：高级功能（2-3 周）

**Week 6-7: Agent 编排**
- [ ] 编排引擎实现
- [ ] 编排编辑器 UI
- [ ] 执行追踪
- [ ] 触发器系统

**Week 8: 文件系统增强**
- [ ] 文件树组件
- [ ] 文件预览（多格式支持）
- [ ] 历史追踪
- [ ] Diff 显示

### 阶段 4：优化与测试（1-2 周）

**Week 9: 性能优化**
- [ ] 虚拟滚动优化
- [ ] 缓存策略
- [ ] 资源监控
- [ ] 数据库优化

**Week 10: 测试与发布**
- [ ] E2E 测试完善
- [ ] 性能测试
- [ ] Bug 修复
- [ ] 打包发布

---

## 项目结构

```
legal-cowork-2/
├── src/
│   ├── main/                      # Electron Main Process
│   │   ├── index.ts
│   │   ├── services/
│   │   │   ├── database.ts
│   │   │   ├── instanceManager.ts
│   │   │   ├── sessionManager.ts
│   │   │   ├── projectManager.ts
│   │   │   ├── eventBus.ts
│   │   │   ├── healthMonitor.ts
│   │   │   ├── fileManager.ts
│   │   │   └── orchestrator.ts
│   │   └── ipc/
│   │
│   ├── renderer/                  # Electron Renderer Process
│   │   ├── App.tsx
│   │   ├── pages/
│   │   │   ├── Home/
│   │   │   ├── Workspace/
│   │   │   ├── Settings/
│   │   │   ├── Projects/
│   │   │   └── Orchestration/
│   │   ├── components/
│   │   │   ├── Layout/
│   │   │   ├── MessageParts/
│   │   │   ├── FileTree/
│   │   │   ├── TabBar/
│   │   │   ├── Inspector/
│   │   │   └── ErrorBoundary/
│   │   └── stores/
│   │
│   ├── preload/
│   │   └── index.ts
│   │
│   └── shared/
│       ├── types/
│       ├── constants/
│       └── utils/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
│
├── docs/
│   └── plans/
│
├── docker/
│   ├── Dockerfile
│   └── entrypoint.sh
│
└── package.json
```

---

## 附录

### 关键决策

1. **Docker 架构** ✅ - 使用 Docker 隔离运行 OpenCode，保障稳定性和安全性
2. **双层存储** ✅ - 本地数据库存元数据 + Docker Volume 存会话数据
3. **配置层级** ✅ - 支持全局配置和项目级配置，项目配置覆盖全局
4. **实例策略** ✅ - 混合架构：1 主实例 + N 子实例（按需启动）

### 待确认问题

1. OpenCode API 是否支持在同一会话中切换 Agent？
2. MCP 配置如何在 Docker 容器中生效？
3. OpenCode 会话数据在 Docker Volume 中的存储格式？

### 参考文档

- OpenCode API 文档：`/Users/houden/legal-cowork 2/docs/opencode/`
- 原始需求：多会话、持久化、多项目、Agent 编排
- 技术约束：Docker 运行环境，数据库存储

---

**设计完成日期**：2026-01-20
**设计者**：Claude Sonnet 4.5
**状态**：已通过，待实施
