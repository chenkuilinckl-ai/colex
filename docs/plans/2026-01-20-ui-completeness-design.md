# Legal Cowork UI 完善设计方案

**日期**: 2026-01-20
**版本**: 1.0
**设计原则**: 保持极简风格，专注功能完整性

---

## 问题总结

### 1. 渲染缺失
- **Agent/Subtask Part**: 多代理任务的可视化缺失
- **Permission Part**: 权限请求UI不明显
- **Question Part**: 虽然已实现但需要增强
- **Patch Part**: 文件变更diff预览不够清晰
- **Step Part**: step-start/step-finish流程可视化弱

### 2. Progress问题
- **多TodoWrite累积**: 同一session中多次TodoWrite调用，todos没有正确合并
- **多并行Agent**: Task tool启动的子agent，每个有独立progress，UI只显示主session
- **实时更新延迟**: inspectorStore的事件处理需要优化

### 3. 文件空间混淆
- **当前状态**: workspace未挂载，用户看不到AI在哪个文件夹工作
- **需求**: 三个独立空间 - Container内部 + 用户项目 + 交付物

---

## 第一部分：文件空间架构

### 1.1 三空间模型

```
┌─────────────────────────────────────────────────────┐
│              Legal Cowork 文件空间                    │
├─────────────────────────────────────────────────────┤
│                                                     │
│  Container Internal (/workspace)                   │
│  ┌─────────────────────────────────────────────┐   │
│  │ .temp/                                      │   │
│  │ ├── script_xxx.py      ← AI生成的临时脚本    │   │
│  │ ├── analysis.md        ← 中间分析文档        │   │
│  │ └── cache/             ← 缓存数据            │   │
│  └─────────────────────────────────────────────┘   │
│  🔒 隔离空间，不映射宿主机                          │
│                                                     │
│  Project Workspace (/project) ← 挂载                │
│  ┌─────────────────────────────────────────────┐   │
│  │ /Users/user/my-legal-project/               │   │
│  │ ├── contracts/                              │   │
│  │ ├── documents/                              │   │
│  │ └── src/                                    │   │
│  └─────────────────────────────────────────────┘   │
│  📁 用户选择的工作目录，AI可读写                     │
│                                                     │
│  Deliverables (/output) ← 挂载                     │
│  ┌─────────────────────────────────────────────┐   │
│  │ /Users/user/.legalcowork/outfile/           │   │
│  │ ├── report_2026-01-20.pdf                  │   │
│  │ ├── translated_contract.docx               │   │
│  │ └── summary.md                              │   │
│  └─────────────────────────────────────────────┘   │
│  📤 最终交付物，显示在Deliverables面板              │
│                                                     │
└─────────────────────────────────────────────────────┘
```

### 1.2 Docker配置修改

**文件**: `src/main/services/dockerController.ts`

```typescript
async startContainer(
  projectPath: string,
  envVars: Record<string, string> = {}
): Promise<string> {
  const outputPath = join(app.getPath('userData'), 'output')

  // 确保目录存在
  await fs.mkdir(outputPath, { recursive: true })

  // 创建容器配置
  this.container = await docker.createContainer({
    Image: IMAGE_NAME,
    name: CONTAINER_NAME,
    ExposedPorts: { '4096/tcp': {} },
    Env: envArray,
    HostConfig: {
      PortBindings: {
        '4096/tcp': [{ HostPort: '0' }]
      },
      Binds: [
        `${projectPath}:/project:rw`,      // 新增：挂载用户项目
        `${outputPath}:/output:rw`         // 保留：交付物目录
        // /workspace 不挂载，容器内部隔离
      ],
      Memory: 4 * 1024 * 1024 * 1024,
      CpuQuota: 200000,
      NetworkMode: 'bridge',
      SecurityOpt: ['no-new-privileges']
    }
  })

  await this.container.start()

  // 创建workspace临时目录结构
  await this.exec(['mkdir', '-p', '/workspace/.temp'])

  const info = await this.container.inspect()
  return info.NetworkSettings.Ports['4096/tcp']?.[0]?.HostPort || '4096'
}
```

### 1.3 IPC API扩展

**文件**: `src/main/index.ts`

```typescript
// 新增：列出容器内部文件
ipcMain.handle('container:listFiles', async (_, path: string = '/workspace') => {
  try {
    const { stdout } = await dockerController.exec([
      'find', path, '-maxdepth', '3', '-type', 'f',
      '-not', '-path', '*/.*',
      '-not', '-path', '*/node_modules/*'
    ])

    const files = stdout.split('\n').filter(Boolean)
    return files.map(filePath => ({
      path: filePath,
      name: basename(filePath),
      size: 0, // 需要额外stat调用获取
      modifiedAt: new Date()
    }))
  } catch (error) {
    console.error('Failed to list container files:', error)
    return []
  }
})

// 新增：读取容器内文件
ipcMain.handle('container:readFile', async (_, filePath: string) => {
  try {
    const { stdout } = await dockerController.exec(['cat', filePath])
    return stdout
  } catch (error) {
    console.error('Failed to read container file:', error)
    return null
  }
})

// 新增：从容器复制到宿主机
ipcMain.handle('container:downloadFile', async (_, containerPath: string, localPath: string) => {
  const { exec } = await import('child_process')
  const { promisify } = await import('util')
  const execAsync = promisify(exec)

  try {
    await execAsync(`docker cp legal-cowork-sandbox:${containerPath} "${localPath}"`)
    return true
  } catch (error) {
    console.error('Failed to download from container:', error)
    return false
  }
})
```

### 1.4 前端类型定义

**文件**: `src/shared/types/database.ts`

```typescript
// 容器文件
export interface ContainerFile {
  path: string
  name: string
  type: 'file' | 'directory'
  size: number
  modifiedAt: Date
}

// 文件空间类型
export type FileSpaceType = 'container' | 'project' | 'output'

export interface FileItem {
  id: string
  space: FileSpaceType
  path: string
  name: string
  mime?: string
  size?: number
  preview?: string
  timestamp: number
}
```

---

## 第二部分：缺失元素渲染

### 2.1 Agent Part 渲染

**目的**: 显示子代理启动信息

**文件**: `src/renderer/components/MessageParts/index.tsx`

```typescript
// 已有AgentPartView，需要增强样式
export function AgentPartView({ part }: { part: AgentPart }) {
  return (
    <div className="part-agent">
      <div className="agent-header">
        <Icon name="smart_toy" size={16} />
        <span className="agent-name">{part.name}</span>
        <span className="agent-badge">Subagent</span>
      </div>
      {part.description && (
        <div className="agent-description">{part.description}</div>
      )}
    </div>
  )
}
```

**CSS**: `src/renderer/components/MessageParts/MessageParts.css`

```css
.part-agent {
  background: var(--bg-secondary);
  border-left: 3px solid var(--accent-secondary);
  padding: 12px 16px;
  margin: 8px 0;
  border-radius: 4px;
}

.agent-header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.agent-name {
  font-weight: 500;
  font-size: 14px;
  color: var(--text-primary);
  flex: 1;
}

.agent-badge {
  font-size: 11px;
  padding: 2px 8px;
  background: var(--accent-secondary);
  color: white;
  border-radius: 10px;
}

.agent-description {
  margin-top: 8px;
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.4;
}
```

### 2.2 Subtask Part 渲染

**目的**: 显示子任务信息

```typescript
export function SubtaskPartView({ part }: { part: SubtaskPart }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="part-subtask">
      <div className="subtask-header" onClick={() => setExpanded(!expanded)}>
        <Icon name="subdirectory_arrow_right" size={16} />
        <span className="subtask-agent">{part.agent}</span>
        <span className="subtask-desc-preview">{part.description.slice(0, 50)}...</span>
        <Icon name={expanded ? 'expand_less' : 'expand_more'} size={16} />
      </div>
      {expanded && (
        <div className="subtask-content">
          <div className="subtask-section">
            <span className="subtask-label">Task:</span>
            <p>{part.description}</p>
          </div>
          {part.prompt && (
            <div className="subtask-section">
              <span className="subtask-label">Prompt:</span>
              <pre className="subtask-prompt">{part.prompt}</pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
```

**CSS**:

```css
.part-subtask {
  background: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  margin: 8px 0;
  overflow: hidden;
}

.subtask-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  cursor: pointer;
  transition: background var(--duration-fast);
}

.subtask-header:hover {
  background: var(--bg-hover);
}

.subtask-agent {
  font-weight: 500;
  font-size: 13px;
  color: var(--accent-primary);
}

.subtask-desc-preview {
  flex: 1;
  font-size: 12px;
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.subtask-content {
  padding: 12px;
  border-top: 1px solid var(--border-color);
  background: var(--bg-primary);
}

.subtask-section {
  margin-bottom: 12px;
}

.subtask-section:last-child {
  margin-bottom: 0;
}

.subtask-label {
  font-size: 11px;
  font-weight: 500;
  color: var(--text-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  display: block;
  margin-bottom: 4px;
}

.subtask-prompt {
  font-family: var(--font-mono);
  font-size: 12px;
  background: var(--bg-secondary);
  padding: 8px;
  border-radius: 3px;
  overflow-x: auto;
}
```

### 2.3 Permission Part 渲染

**目的**: 显示权限请求，允许用户批准/拒绝

**类型定义**:

```typescript
export interface PermissionPart extends BasePart {
  type: 'permission'
  tool: string
  description: string
  status: 'pending' | 'approved' | 'denied'
  input?: Record<string, unknown>
}
```

**组件**:

```typescript
export function PermissionPartView({
  part,
  onRespond
}: {
  part: PermissionPart
  onRespond?: (approved: boolean) => void
}) {
  const isPending = part.status === 'pending'

  return (
    <div className={`part-permission ${part.status}`}>
      <div className="permission-header">
        <Icon name="shield" size={16} />
        <span className="permission-title">Permission Request</span>
        {part.status === 'approved' && <Icon name="check_circle" size={14} className="success" />}
        {part.status === 'denied' && <Icon name="cancel" size={14} className="error" />}
      </div>

      <div className="permission-body">
        <div className="permission-tool">
          <Icon name={getToolIcon(part.tool)} size={14} />
          <span>{formatToolName(part.tool)}</span>
        </div>
        <p className="permission-description">{part.description}</p>

        {part.input && (
          <details className="permission-details">
            <summary>View details</summary>
            <pre className="permission-input">{JSON.stringify(part.input, null, 2)}</pre>
          </details>
        )}
      </div>

      {isPending && (
        <div className="permission-actions">
          <button
            className="permission-btn deny"
            onClick={() => onRespond?.(false)}
          >
            <Icon name="close" size={14} />
            Deny
          </button>
          <button
            className="permission-btn approve"
            onClick={() => onRespond?.(true)}
          >
            <Icon name="check" size={14} />
            Approve
          </button>
        </div>
      )}
    </div>
  )
}
```

**CSS**:

```css
.part-permission {
  background: var(--bg-surface);
  border: 2px solid var(--border-color);
  border-radius: 6px;
  margin: 12px 0;
  overflow: hidden;
}

.part-permission.pending {
  border-color: var(--warning-color);
  box-shadow: 0 0 0 3px rgba(255, 193, 7, 0.1);
}

.part-permission.approved {
  border-color: var(--success-color);
}

.part-permission.denied {
  border-color: var(--error-color);
  opacity: 0.7;
}

.permission-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  background: var(--bg-tertiary);
  border-bottom: 1px solid var(--border-color);
}

.permission-title {
  flex: 1;
  font-weight: 500;
  font-size: 13px;
}

.permission-body {
  padding: 16px;
}

.permission-tool {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--text-secondary);
}

.permission-description {
  font-size: 14px;
  color: var(--text-primary);
  margin: 0 0 12px 0;
  line-height: 1.5;
}

.permission-details {
  margin-top: 12px;
}

.permission-details summary {
  font-size: 12px;
  color: var(--text-tertiary);
  cursor: pointer;
  user-select: none;
}

.permission-input {
  font-family: var(--font-mono);
  font-size: 11px;
  background: var(--bg-secondary);
  padding: 8px;
  border-radius: 3px;
  margin-top: 8px;
  overflow-x: auto;
}

.permission-actions {
  display: flex;
  gap: 8px;
  padding: 12px 16px;
  background: var(--bg-tertiary);
  border-top: 1px solid var(--border-color);
}

.permission-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border: 1px solid var(--border-color);
  border-radius: 4px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all var(--duration-fast);
}

.permission-btn.deny {
  background: white;
  color: var(--text-secondary);
}

.permission-btn.deny:hover {
  background: var(--bg-hover);
  border-color: var(--error-color);
  color: var(--error-color);
}

.permission-btn.approve {
  background: var(--accent-primary);
  color: white;
  border-color: var(--accent-primary);
}

.permission-btn.approve:hover {
  background: var(--accent-secondary);
  border-color: var(--accent-secondary);
}
```

### 2.4 Patch Part 增强

**目的**: 显示文件diff预览

**增强版本**:

```typescript
export function PatchPartView({ part }: { part: PatchPart }) {
  const [expandedFile, setExpandedFile] = useState<string | null>(null)
  const [diffContent, setDiffContent] = useState<Record<string, string>>({})

  const loadDiff = async (filePath: string) => {
    if (diffContent[filePath]) return

    try {
      // 通过hash读取patch内容
      const content = await window.electronAPI?.file?.readPatch?.(part.hash, filePath)
      if (content) {
        setDiffContent(prev => ({ ...prev, [filePath]: content }))
      }
    } catch (error) {
      console.error('Failed to load diff:', error)
    }
  }

  const toggleFile = (filePath: string) => {
    if (expandedFile === filePath) {
      setExpandedFile(null)
    } else {
      setExpandedFile(filePath)
      loadDiff(filePath)
    }
  }

  return (
    <div className="part-patch">
      <div className="patch-header">
        <Icon name="difference" size={16} />
        <span className="patch-title">File Changes</span>
        <span className="patch-count">{part.files.length} file(s)</span>
      </div>

      <div className="patch-files">
        {part.files.map((file, i) => {
          const isExpanded = expandedFile === file

          return (
            <div key={i} className="patch-file">
              <div
                className="patch-file-header"
                onClick={() => toggleFile(file)}
              >
                <Icon name={isExpanded ? 'folder_open' : 'description'} size={14} />
                <span className="patch-file-path">{file}</span>
                <Icon name={isExpanded ? 'expand_less' : 'expand_more'} size={14} />
              </div>

              {isExpanded && (
                <div className="patch-diff">
                  {diffContent[file] ? (
                    <pre className="diff-content">{diffContent[file]}</pre>
                  ) : (
                    <div className="diff-loading">
                      <span className="spinner-small" />
                      Loading diff...
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
```

**CSS**:

```css
.part-patch {
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  margin: 12px 0;
  overflow: hidden;
}

.patch-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  background: var(--bg-tertiary);
  border-bottom: 1px solid var(--border-color);
}

.patch-title {
  flex: 1;
  font-weight: 500;
  font-size: 13px;
}

.patch-count {
  font-size: 11px;
  padding: 2px 8px;
  background: var(--bg-secondary);
  border-radius: 10px;
  color: var(--text-secondary);
}

.patch-files {
  max-height: 400px;
  overflow-y: auto;
}

.patch-file {
  border-bottom: 1px solid var(--border-subtle);
}

.patch-file:last-child {
  border-bottom: none;
}

.patch-file-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  cursor: pointer;
  transition: background var(--duration-fast);
}

.patch-file-header:hover {
  background: var(--bg-hover);
}

.patch-file-path {
  flex: 1;
  font-size: 13px;
  font-family: var(--font-mono);
  color: var(--text-primary);
}

.patch-diff {
  padding: 0;
  background: var(--bg-primary);
  border-top: 1px solid var(--border-subtle);
}

.diff-content {
  margin: 0;
  padding: 12px;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.5;
  overflow-x: auto;
  background: var(--bg-code);
}

.diff-content .diff-add {
  background: rgba(46, 160, 67, 0.15);
  color: #2ea043;
}

.diff-content .diff-remove {
  background: rgba(248, 81, 73, 0.15);
  color: #f85149;
}

.diff-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 20px;
  justify-content: center;
  color: var(--text-tertiary);
  font-size: 12px;
}
```

### 2.5 Step Flow 可视化

**目的**: 在Progress中显示step-start和step-finish

**文件**: `src/renderer/stores/inspectorStore.ts`

添加step tracking:

```typescript
interface StepInfo {
  id: string
  sessionId: string
  startTime: number
  endTime?: number
  status: 'running' | 'completed'
  tokens?: {
    input: number
    output: number
    reasoning: number
  }
  cost?: number
}

interface InspectorState {
  // ... existing fields
  steps: StepInfo[]

  // ... existing actions
  addStep: (step: StepInfo) => void
  updateStep: (stepId: string, update: Partial<StepInfo>) => void
}

// In handleEvent:
case 'message.part.updated':
  const part = event.properties?.part

  // Track step-start
  if (part?.type === 'step-start') {
    const step: StepInfo = {
      id: part.id,
      sessionId: part.sessionID,
      startTime: Date.now(),
      status: 'running'
    }
    get().addStep(step)
  }

  // Track step-finish
  if (part?.type === 'step-finish') {
    get().updateStep(part.id, {
      endTime: Date.now(),
      status: 'completed',
      tokens: part.tokens,
      cost: part.cost
    })
  }
  break
```

**组件**: `src/renderer/components/Progress/Progress.tsx`

在progress底部显示step信息:

```typescript
export function Progress() {
  const todos = useTodos()
  const steps = useInspectorStore(state => state.steps)
  const activeSteps = steps.filter(s => s.status === 'running')

  // ... existing todo rendering

  return (
    <div className="progress-container">
      {/* Todo list */}
      {/* ... existing code ... */}

      {/* Step info - 显示当前运行的step */}
      {activeSteps.length > 0 && (
        <div className="progress-steps-info">
          {activeSteps.map(step => (
            <div key={step.id} className="step-running">
              <span className="spinner-small" />
              <span className="step-label">Processing...</span>
              <span className="step-time">
                {Math.floor((Date.now() - step.startTime) / 1000)}s
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
```

**CSS**:

```css
.progress-steps-info {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--border-subtle);
}

.step-running {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: var(--bg-tertiary);
  border-radius: 4px;
  font-size: 12px;
}

.step-label {
  flex: 1;
  color: var(--text-secondary);
}

.step-time {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-tertiary);
}
```

---

## 第三部分：Progress多实例管理

### 3.1 问题分析

当前问题：
1. **多TodoWrite累积**: inspectorStore直接替换todos，而不是智能合并
2. **多Agent并行**: 子agent的progress没有独立tracking
3. **实时更新**: 依赖event stream，但UI没有强制re-render

### 3.2 解决方案：分层Progress系统

**数据模型**:

```typescript
// Session级别的Progress（主session）
interface SessionProgress {
  sessionId: string
  todos: Todo[]
  lastUpdated: number
}

// Agent级别的Progress（子agent）
interface AgentProgress {
  agentId: string
  parentSessionId: string
  agentName: string
  todos: Todo[]
  status: 'running' | 'completed' | 'error'
  lastUpdated: number
}

interface InspectorState {
  // 主session的progress
  mainProgress: SessionProgress | null

  // 子agents的progress列表
  agentProgress: AgentProgress[]

  // Actions
  updateMainProgress: (todos: Todo[]) => void
  updateAgentProgress: (agentId: string, todos: Todo[]) => void
  clearAgentProgress: (agentId: string) => void
}
```

**Store实现**: `src/renderer/stores/inspectorStore.ts`

```typescript
export const useInspectorStore = create<InspectorState>((set, get) => ({
  // ... existing state
  mainProgress: null,
  agentProgress: [],

  updateMainProgress: (todos) => {
    const sessionId = get().activeSessionId
    if (!sessionId) return

    set({
      mainProgress: {
        sessionId,
        todos,
        lastUpdated: Date.now()
      }
    })

    // 持久化到DB
    window.electronAPI.todo.saveBatch(sessionId, todos).catch(console.error)
  },

  updateAgentProgress: (agentId, todos) => {
    set((state) => {
      const existing = state.agentProgress.find(a => a.agentId === agentId)

      if (existing) {
        return {
          agentProgress: state.agentProgress.map(a =>
            a.agentId === agentId
              ? { ...a, todos, lastUpdated: Date.now() }
              : a
          )
        }
      } else {
        // 新agent
        return {
          agentProgress: [...state.agentProgress, {
            agentId,
            parentSessionId: state.activeSessionId || '',
            agentName: 'Subagent',
            todos,
            status: 'running',
            lastUpdated: Date.now()
          }]
        }
      }
    })
  },

  clearAgentProgress: (agentId) => {
    set((state) => ({
      agentProgress: state.agentProgress.filter(a => a.agentId !== agentId)
    }))
  },

  handleEvent: (event) => {
    const state = get()

    switch (event.type) {
      case 'message.part.updated':
        const part = event.properties?.part
        if (!part) return

        // TodoWrite from main session
        if (part.tool?.toLowerCase() === 'todowrite' && part.sessionID === state.activeSessionId) {
          const todos = part.state?.input?.todos || part.state?.output?.todos
          if (todos && Array.isArray(todos)) {
            get().updateMainProgress(todos)
          }
        }

        // TodoWrite from subagent (different sessionID)
        if (part.tool?.toLowerCase() === 'todowrite' && part.sessionID !== state.activeSessionId) {
          const todos = part.state?.input?.todos || part.state?.output?.todos
          if (todos && Array.isArray(todos)) {
            get().updateAgentProgress(part.sessionID, todos)
          }
        }

        // Agent task completed
        if (part.type === 'agent' && part.state?.status === 'completed') {
          get().clearAgentProgress(part.sessionID)
        }

        break
    }
  }
}))
```

### 3.3 Progress组件重构

**文件**: `src/renderer/components/Progress/Progress.tsx`

```typescript
export function Progress() {
  const mainProgress = useInspectorStore(state => state.mainProgress)
  const agentProgress = useInspectorStore(state => state.agentProgress)

  const hasProgress = mainProgress?.todos.length || agentProgress.length > 0

  if (!hasProgress) {
    return (
      <div className="progress-empty">
        <div className="progress-dots">
          <Icon name="radio_button_unchecked" size={18} className="dot pending" />
          <span className="dot-line" />
          <Icon name="radio_button_unchecked" size={18} className="dot pending" />
          <span className="dot-line" />
          <Icon name="radio_button_unchecked" size={18} className="dot pending" />
        </div>
        <p className="progress-hint">Task progress will appear here</p>
      </div>
    )
  }

  return (
    <div className="progress-container">
      {/* Main session progress */}
      {mainProgress && mainProgress.todos.length > 0 && (
        <div className="progress-section">
          <div className="progress-section-header">
            <span className="progress-section-title">Main Task</span>
            <span className="progress-count">
              {mainProgress.todos.filter(t => t.status === 'completed').length}/
              {mainProgress.todos.length}
            </span>
          </div>

          <div className="progress-bar-container">
            <div
              className="progress-bar"
              style={{
                width: `${(mainProgress.todos.filter(t => t.status === 'completed').length / mainProgress.todos.length) * 100}%`
              }}
            />
          </div>

          <div className="progress-steps">
            {mainProgress.todos.map((todo, index) => (
              <TodoItem key={todo.id || index} todo={todo} index={index} />
            ))}
          </div>
        </div>
      )}

      {/* Agent progress sections */}
      {agentProgress.map(agent => (
        <div key={agent.agentId} className="progress-section agent-section">
          <div className="progress-section-header">
            <Icon name="smart_toy" size={14} />
            <span className="progress-section-title">{agent.agentName}</span>
            <span className="progress-count">
              {agent.todos.filter(t => t.status === 'completed').length}/
              {agent.todos.length}
            </span>
          </div>

          <div className="progress-bar-container mini">
            <div
              className="progress-bar agent-bar"
              style={{
                width: `${(agent.todos.filter(t => t.status === 'completed').length / agent.todos.length) * 100}%`
              }}
            />
          </div>

          <div className="progress-steps compact">
            {agent.todos.map((todo, index) => (
              <TodoItem key={todo.id || index} todo={todo} index={index} compact />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// TodoItem子组件
function TodoItem({ todo, index, compact = false }: {
  todo: Todo
  index: number
  compact?: boolean
}) {
  const displayStatus = mapStatus(todo.status)
  const displayText = displayStatus === 'running' && todo.activeForm
    ? todo.activeForm
    : todo.content

  return (
    <div className={`progress-step ${displayStatus} ${compact ? 'compact' : ''}`.trim()}>
      <div className="step-indicator">
        {displayStatus === 'completed' && <Icon name="check_circle" size={compact ? 14 : 16} filled />}
        {displayStatus === 'running' && <span className="spinner-small" />}
        {displayStatus === 'pending' && <Icon name="radio_button_unchecked" size={compact ? 14 : 16} />}
        {displayStatus === 'cancelled' && <Icon name="cancel" size={compact ? 14 : 16} />}
      </div>
      <span className="step-label">{displayText}</span>
    </div>
  )
}
```

**CSS更新**: `src/renderer/components/Progress/Progress.css`

```css
.progress-section {
  margin-bottom: 24px;
}

.progress-section:last-child {
  margin-bottom: 0;
}

.progress-section-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.progress-section-title {
  flex: 1;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-primary);
}

.progress-count {
  font-size: 11px;
  font-family: var(--font-mono);
  color: var(--text-tertiary);
}

.agent-section {
  padding: 12px;
  background: var(--bg-tertiary);
  border-radius: 6px;
  border-left: 3px solid var(--accent-secondary);
}

.agent-section .progress-section-title {
  font-size: 12px;
}

.progress-bar-container.mini {
  height: 4px;
}

.progress-bar.agent-bar {
  background: var(--accent-secondary);
}

.progress-steps.compact {
  gap: 4px;
}

.progress-step.compact {
  padding: 6px 8px;
  font-size: 12px;
}

.progress-step.compact .step-indicator {
  margin-right: 6px;
}
```

---

## 第四部分：Inspector面板增强

### 4.1 新增Container Files标签

**文件**: `src/renderer/components/Context/ContainerFiles.tsx`

```typescript
import React, { useState, useEffect } from 'react'
import { Icon } from '../common/Icon'
import './ContainerFiles.css'

interface ContainerFile {
  path: string
  name: string
  size: number
  modifiedAt: Date
}

export function ContainerFiles() {
  const [files, setFiles] = useState<ContainerFile[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [fileContent, setFileContent] = useState<string>('')

  // 加载文件列表
  useEffect(() => {
    loadFiles()

    // 每5秒刷新一次
    const interval = setInterval(loadFiles, 5000)
    return () => clearInterval(interval)
  }, [])

  const loadFiles = async () => {
    try {
      const result = await window.electronAPI?.container?.listFiles?.('/workspace')
      if (result) {
        setFiles(result)
      }
    } catch (error) {
      console.error('Failed to load container files:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleFileClick = async (filePath: string) => {
    setSelectedFile(filePath)
    try {
      const content = await window.electronAPI?.container?.readFile?.(filePath)
      if (content) {
        setFileContent(content)
      }
    } catch (error) {
      console.error('Failed to read file:', error)
      setFileContent('Error loading file')
    }
  }

  const handleDownload = async (filePath: string) => {
    const fileName = filePath.split('/').pop()
    const savePath = await window.electronAPI?.dialog?.showSaveDialog?.({
      defaultPath: fileName
    })

    if (savePath) {
      await window.electronAPI?.container?.downloadFile?.(filePath, savePath)
    }
  }

  if (loading) {
    return (
      <div className="container-files-loading">
        <span className="spinner" />
        <p>Loading container files...</p>
      </div>
    )
  }

  if (files.length === 0) {
    return (
      <div className="container-files-empty">
        <Icon name="folder_open" size={32} />
        <p>No files in container workspace</p>
        <span className="hint">AI-generated scripts and temp files will appear here</span>
      </div>
    )
  }

  return (
    <div className="container-files">
      <div className="container-files-header">
        <span className="file-count">{files.length} file(s)</span>
        <button className="refresh-btn" onClick={loadFiles}>
          <Icon name="refresh" size={14} />
        </button>
      </div>

      <div className="container-files-list">
        {files.map(file => (
          <div
            key={file.path}
            className={`container-file-item ${selectedFile === file.path ? 'selected' : ''}`}
            onClick={() => handleFileClick(file.path)}
          >
            <Icon name="description" size={16} />
            <div className="file-info">
              <span className="file-name">{file.name}</span>
              <span className="file-path">{file.path}</span>
            </div>
            <button
              className="download-btn"
              onClick={(e) => {
                e.stopPropagation()
                handleDownload(file.path)
              }}
            >
              <Icon name="download" size={14} />
            </button>
          </div>
        ))}
      </div>

      {selectedFile && (
        <div className="file-preview">
          <div className="preview-header">
            <span className="preview-title">{selectedFile}</span>
            <button className="close-preview" onClick={() => setSelectedFile(null)}>
              <Icon name="close" size={14} />
            </button>
          </div>
          <pre className="preview-content">{fileContent}</pre>
        </div>
      )}
    </div>
  )
}
```

**CSS**: `src/renderer/components/Context/ContainerFiles.css`

```css
.container-files {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.container-files-loading,
.container-files-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
  color: var(--text-tertiary);
  text-align: center;
}

.container-files-empty .hint {
  font-size: 12px;
  margin-top: 8px;
  max-width: 200px;
}

.container-files-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border-subtle);
}

.file-count {
  font-size: 12px;
  color: var(--text-secondary);
}

.refresh-btn {
  background: none;
  border: none;
  padding: 4px;
  cursor: pointer;
  color: var(--text-tertiary);
  transition: color var(--duration-fast);
}

.refresh-btn:hover {
  color: var(--text-primary);
}

.container-files-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.container-file-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 4px;
  cursor: pointer;
  transition: background var(--duration-fast);
  margin-bottom: 4px;
}

.container-file-item:hover {
  background: var(--bg-hover);
}

.container-file-item.selected {
  background: var(--bg-selected);
}

.file-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.file-name {
  font-size: 13px;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-path {
  font-size: 11px;
  font-family: var(--font-mono);
  color: var(--text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.download-btn {
  background: none;
  border: none;
  padding: 4px;
  cursor: pointer;
  color: var(--text-tertiary);
  opacity: 0;
  transition: all var(--duration-fast);
}

.container-file-item:hover .download-btn {
  opacity: 1;
}

.download-btn:hover {
  color: var(--accent-primary);
}

.file-preview {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--bg-primary);
  z-index: 10;
  display: flex;
  flex-direction: column;
}

.preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border-color);
  background: var(--bg-tertiary);
}

.preview-title {
  font-size: 12px;
  font-family: var(--font-mono);
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.close-preview {
  background: none;
  border: none;
  padding: 4px;
  cursor: pointer;
  color: var(--text-tertiary);
}

.close-preview:hover {
  color: var(--text-primary);
}

.preview-content {
  flex: 1;
  margin: 0;
  padding: 16px;
  overflow: auto;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.5;
  background: var(--bg-code);
}
```

### 4.2 Inspector面板更新

**文件**: `src/renderer/components/Layout/Inspector.tsx`

```typescript
import { ContainerFiles } from '../Context/ContainerFiles'

export function Inspector() {
  // ... existing code

  return (
    <aside className={`inspector ${inspectorCollapsed ? 'collapsed' : ''}`}>
      {/* ... existing collapse button ... */}

      <CollapsibleSection icon="checklist" title="Progress" defaultExpanded={true}>
        <Progress />
      </CollapsibleSection>

      {/* 新增：Container Files */}
      <CollapsibleSection
        icon="folder"
        title="Container Files"
        hint="Files in container workspace"
        defaultExpanded={true}
      >
        <ContainerFiles />
      </CollapsibleSection>

      {/* 保留：Deliverables */}
      <CollapsibleSection
        icon="download_done"
        title="Deliverables"
        hint="Files downloaded to local outfile"
        defaultExpanded={true}
      >
        <Outfile />
      </CollapsibleSection>

      <CollapsibleSection icon="history" title="Activity" defaultExpanded={false}>
        <Context />
      </CollapsibleSection>
    </aside>
  )
}
```

---

## 第五部分：System Prompt增强

### 5.1 文件空间指导

**文件**: `src/shared/constants/systemPrompts.ts`

```typescript
export const FILE_SPACE_GUIDANCE = `# File Space Architecture

You are running in a Docker container with THREE distinct file spaces:

## 1. Container Internal (/workspace)
- **Purpose**: Temporary workspace for scripts, intermediate files, analysis
- **Visibility**: Not visible to user's host machine
- **Lifespan**: Exists only while container is running
- **Use for**:
  - Python/Shell scripts you generate
  - Temporary data processing
  - Cache files
  - Analysis documents

Example:
\`\`\`bash
# Generate a script in container workspace
cat > /workspace/analyze.py << 'EOF'
import pandas as pd
# ... your code ...
EOF

python3 /workspace/analyze.py
\`\`\`

## 2. Project Workspace (/project)
- **Purpose**: User's selected project folder (mounted from host)
- **Visibility**: Fully synced with user's host machine
- **Use for**:
  - Reading user's project files
  - Modifying code in user's repository
  - Creating files that are part of the project

Example:
\`\`\`bash
# Read user's code
cat /project/src/main.py

# Modify user's file
edit /project/README.md
\`\`\`

## 3. Deliverables (/output)
- **Purpose**: Final deliverables for the user (mounted to host)
- **Visibility**: Appears in user's Deliverables panel
- **Use for**:
  - Reports (PDF, DOCX, MD)
  - Generated documents
  - Final results the user requested

Example:
\`\`\`bash
# Generate final report
python3 /workspace/generate_report.py > /output/analysis_report.md
\`\`\`

## Decision Tree

**When writing a file, ask:**
1. Is this a temporary script/intermediate file? → /workspace
2. Is this part of the user's project? → /project
3. Is this a final deliverable the user requested? → /output

**Default behavior:**
- Scripts you generate: /workspace
- User's project files: /project
- Final outputs: /output
`

export const ENHANCED_SYSTEM_PROMPT = `${TODO_WRITE_GUIDANCE}

${FILE_SPACE_GUIDANCE}

## Additional Guidelines

- Use TodoWrite tool for multi-step tasks
- When starting subtasks with Task tool, each subtask should have its own TodoWrite
- Be explicit about which file space you're using when creating files
- Explain to the user where files are located if they ask
`

export const DEFAULT_SYSTEM_PROMPT = ENHANCED_SYSTEM_PROMPT
```

### 5.2 应用System Prompt

**文件**: `src/main/services/opencodeClient.ts`

```typescript
export async function createSession(title: string, systemPrompt?: string) {
  const session = await client.session.create({
    body: {
      title,
      systemPrompt: systemPrompt || DEFAULT_SYSTEM_PROMPT
    }
  })

  return session
}

export async function sendMessage(
  sessionId: string,
  message: string,
  options?: { modelId?: string; providerId?: string }
) {
  // 在第一条消息时注入system prompt
  const messages = await client.session.messages({ path: { id: sessionId } })

  if (messages.length === 0) {
    // First message - inject system context
    await client.session.prompt({
      path: { id: sessionId },
      body: {
        noReply: true,
        parts: [{ type: 'text', text: DEFAULT_SYSTEM_PROMPT }]
      }
    })
  }

  // Send actual user message
  return client.session.prompt({
    path: { id: sessionId },
    body: {
      model: {
        providerID: options?.providerId || 'anthropic',
        modelID: options?.modelId || 'claude-3-5-sonnet-20241022'
      },
      parts: [{ type: 'text', text: message }]
    }
  })
}
```

---

## 实施计划

### Phase 1: 文件空间架构 (2天)
- [ ] 修改 dockerController.ts 挂载配置
- [ ] 实现 container IPC APIs
- [ ] 创建 ContainerFiles 组件
- [ ] 更新 Inspector 面板布局
- [ ] 测试三空间文件操作

### Phase 2: 渲染元素补全 (3天)
- [ ] 实现 AgentPartView 增强
- [ ] 实现 SubtaskPartView
- [ ] 实现 PermissionPartView
- [ ] 增强 PatchPartView (diff显示)
- [ ] 添加 Step tracking 到 inspectorStore
- [ ] 更新 PartRenderer 路由

### Phase 3: Progress多实例 (2天)
- [ ] 重构 inspectorStore (mainProgress + agentProgress)
- [ ] 实现 Progress 分层显示
- [ ] 添加 agent progress 数据库持久化
- [ ] 测试多agent并行场景

### Phase 4: System Prompt (1天)
- [ ] 添加文件空间指导文本
- [ ] 集成到 session 创建流程
- [ ] 测试 AI 是否正确理解空间规则

### Phase 5: 测试与优化 (2天)
- [ ] 端到端测试所有新功能
- [ ] 性能优化 (事件处理、渲染)
- [ ] UI 细节打磨
- [ ] 文档更新

**总计**: 10个工作日

---

## 测试场景

### 测试1: 文件空间区分
1. 启动session，选择项目文件夹
2. 要求AI: "生成一个数据分析脚本，处理/project/data.csv，输出报告到deliverables"
3. 验证:
   - 脚本出现在 Container Files 面板
   - 报告出现在 Deliverables 面板
   - 用户项目文件夹未被污染

### 测试2: 多Agent Progress
1. 要求AI: "同时分析三个文件：a.py, b.py, c.py"
2. AI应该使用Task tool启动3个子agent
3. 验证:
   - Progress面板显示 Main Task + 3个Agent sections
   - 每个section独立显示todos
   - 完成后agent sections消失

### 测试3: Permission Request
1. 配置某个工具需要权限 (如bash)
2. 要求AI执行需要权限的操作
3. 验证:
   - PermissionPart正确渲染
   - Approve/Deny按钮可用
   - 点击后状态更新

### 测试4: Patch Preview
1. 要求AI修改多个文件
2. 验证:
   - PatchPart显示文件列表
   - 点击文件显示diff
   - diff格式正确 (+ / - 行)

### 测试5: Step Flow
1. 开始一个复杂任务
2. 验证:
   - Step开始时显示"Processing..."
   - Step结束时显示耗时和token
   - Progress底部实时更新

---

## 附录：类型定义汇总

**文件**: `src/shared/types/messages.ts`

```typescript
export interface PermissionPart extends BasePart {
  type: 'permission'
  tool: string
  description: string
  status: 'pending' | 'approved' | 'denied'
  input?: Record<string, unknown>
}

export interface StepStartPart extends BasePart {
  type: 'step-start'
}

export interface StepFinishPart extends BasePart {
  type: 'step-finish'
  reason: string
  cost: number
  tokens: {
    input: number
    output: number
    reasoning: number
    cache: { read: number; write: number }
  }
}

export type MessagePart =
  | TextPart
  | ReasoningPart
  | FilePart
  | ToolPart
  | StepStartPart
  | StepFinishPart
  | PatchPart
  | AgentPart
  | SubtaskPart
  | QuestionPart
  | PermissionPart
```

---

## 结语

这个设计方案专注于功能完整性，保持极简风格。所有变更都是为了：

1. **补全渲染**: 让OpenCode的所有Part类型都能正确显示
2. **多实例Progress**: 支持主任务+子代理的并行进度追踪
3. **文件空间清晰**: 三个独立空间，用户和AI都能明确知道文件在哪

实施后，Legal Cowork将成为一个功能完整的OpenCode桌面客户端。
