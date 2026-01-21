import { create } from 'zustand'

// OpenCode Todo interface (matches TodoWrite tool format)
export interface Todo {
  id?: string
  content: string           // What needs to be done
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled'
  activeForm?: string       // Present continuous description (e.g., "Running tests")
  priority?: 'high' | 'medium' | 'low'
}

// File artifact from FilePart or PatchPart
interface Artifact {
  id: string
  sessionId: string
  type: 'file' | 'patch'
  path: string
  filename: string
  mime?: string
  url?: string
  files?: string[]  // For patches
  timestamp: number
}

// Tool usage tracking
interface ToolUsage {
  id: string
  sessionId: string
  tool: string
  status: 'pending' | 'running' | 'completed' | 'error'
  title?: string
  startTime: number
  endTime?: number
}

// File change tracking
interface FileChange {
  id: string
  sessionId: string
  path: string
  changeType: 'created' | 'modified' | 'deleted'
  timestamp: number
}

// MCP server usage tracking
interface MCPUsage {
  id: string
  sessionId: string
  serverName: string
  toolName: string
  status: 'running' | 'completed' | 'error'
  timestamp: number
}

// Skill usage tracking
interface SkillUsage {
  id: string
  sessionId: string
  skillName: string
  status: 'running' | 'completed' | 'error'
  timestamp: number
}

interface InspectorState {
  // Progress (Todos)
  todos: Todo[]

  // Artifacts (Files)
  artifacts: Artifact[]

  // Context (Tools + Files)
  toolUsage: ToolUsage[]
  fileChanges: FileChange[]
  mcpUsage: MCPUsage[]
  skillUsage: SkillUsage[]

  // Active session tracking
  activeSessionId: string | null

  // Plan mode status
  isPlanMode: boolean

  // Actions
  setActiveSession: (sessionId: string | null) => void
  updateTodos: (todos: Todo[]) => void
  addArtifact: (artifact: Artifact) => void
  loadArtifacts: (artifacts: Artifact[]) => void
  updateToolUsage: (tool: ToolUsage) => void
  addFileChange: (change: FileChange) => void
  addMCPUsage: (usage: MCPUsage) => void
  addSkillUsage: (usage: SkillUsage) => void
  clearSession: (sessionId: string) => void
  handleEvent: (event: any) => void
  setPlanMode: (isPlanMode: boolean) => void
}

export const useInspectorStore = create<InspectorState>((set, get) => ({
  todos: [],
  artifacts: [],
  toolUsage: [],
  fileChanges: [],
  mcpUsage: [],
  skillUsage: [],
  activeSessionId: null,
  isPlanMode: false,

  setActiveSession: (sessionId) => {
    const currentSessionId = get().activeSessionId
    // Only clear data if switching to a different session
    if (sessionId !== currentSessionId) {
      set({
        activeSessionId: sessionId,
        todos: [],
        artifacts: [],
        toolUsage: [],
        fileChanges: [],
        mcpUsage: [],
        skillUsage: [],
        isPlanMode: false
      })
    } else {
      set({ activeSessionId: sessionId })
    }
  },

  setPlanMode: (isPlanMode) => {
    set({ isPlanMode })
  },

  updateTodos: (todos) => {
    set({ todos })
  },

  addArtifact: (artifact) => {
    set((state) => {
      // Avoid duplicates
      const exists = state.artifacts.some(a => a.id === artifact.id || a.path === artifact.path)
      if (exists) {
        return { artifacts: state.artifacts.map(a => a.id === artifact.id ? artifact : a) }
      }

      // Save to database (only for new artifacts, not loaded ones)
      if (artifact.sessionId && !artifact.id.startsWith('db-')) {
        window.electronAPI.artifact.save({
          session_id: artifact.sessionId,
          file_path: artifact.path,
          mime_type: artifact.mime || 'text/plain',
          preview_data: null
        }).catch(console.error)
      }

      return { artifacts: [...state.artifacts, artifact] }
    })
  },

  loadArtifacts: (artifacts) => {
    set({ artifacts })
  },

  updateToolUsage: (tool) => {
    set((state) => {
      const exists = state.toolUsage.some(t => t.id === tool.id)
      if (exists) {
        return { toolUsage: state.toolUsage.map(t => t.id === tool.id ? tool : t) }
      }
      return { toolUsage: [...state.toolUsage, tool] }
    })
  },

  addFileChange: (change) => {
    set((state) => {
      // Update if same file, otherwise add
      const existingIdx = state.fileChanges.findIndex(c => c.path === change.path)
      if (existingIdx >= 0) {
        const updated = [...state.fileChanges]
        updated[existingIdx] = change
        return { fileChanges: updated }
      }
      return { fileChanges: [...state.fileChanges, change] }
    })
  },

  addMCPUsage: (usage) => {
    set((state) => {
      const exists = state.mcpUsage.some(m => m.id === usage.id)
      if (exists) {
        return { mcpUsage: state.mcpUsage.map(m => m.id === usage.id ? usage : m) }
      }
      return { mcpUsage: [...state.mcpUsage, usage] }
    })
  },

  addSkillUsage: (usage) => {
    set((state) => {
      const exists = state.skillUsage.some(s => s.id === usage.id)
      if (exists) {
        return { skillUsage: state.skillUsage.map(s => s.id === usage.id ? usage : s) }
      }
      return { skillUsage: [...state.skillUsage, usage] }
    })
  },

  clearSession: (sessionId) => {
    const state = get()
    if (state.activeSessionId === sessionId) {
      set({
        todos: [],
        artifacts: [],
        toolUsage: [],
        fileChanges: [],
        mcpUsage: [],
        skillUsage: []
      })
    }
  },

  // Handle OpenCode events
  handleEvent: (event) => {
    const state = get()

    switch (event.type) {
      case 'todo.updated':
        // Update todos from OpenCode
        if (event.properties?.todos) {
          const todos = event.properties.todos
          set({ todos })

          // Save todos to database
          const sessionId = state.activeSessionId
          if (sessionId && todos.length > 0) {
            window.electronAPI.todo.saveBatch(sessionId, todos).catch(console.error)
          }
        }
        break

      case 'message.part.updated':
        const part = event.properties?.part
        if (!part) return

        // Track file parts as artifacts
        if (part.type === 'file') {
          const artifact: Artifact = {
            id: part.id,
            sessionId: part.sessionID,
            type: 'file',
            path: part.url || '',
            filename: part.filename || 'file',
            mime: part.mime,
            url: part.url,
            timestamp: Date.now()
          }
          get().addArtifact(artifact)
        }

        // Track patch parts as artifacts
        if (part.type === 'patch') {
          const artifact: Artifact = {
            id: part.id,
            sessionId: part.sessionID,
            type: 'patch',
            path: part.hash,
            filename: `Changes (${part.files?.length || 0} files)`,
            files: part.files,
            timestamp: Date.now()
          }
          get().addArtifact(artifact)
        }

        // Track tool usage
        if (part.type === 'tool') {
          const toolState = part.state || {}
          const tool: ToolUsage = {
            id: part.callID || part.id,
            sessionId: part.sessionID,
            tool: part.tool,
            status: toolState.status || 'running',
            title: toolState.title,
            startTime: toolState.time?.start || Date.now(),
            endTime: toolState.time?.end
          }
          get().updateToolUsage(tool)

          // Track MCP tool usage (tools with mcp_ prefix or from MCP servers)
          const toolNameLower = part.tool?.toLowerCase() || ''
          if (toolNameLower.startsWith('mcp_') || part.source === 'mcp' || toolState.source === 'mcp') {
            const mcpUsage: MCPUsage = {
              id: part.callID || part.id,
              sessionId: part.sessionID,
              serverName: toolState.serverName || toolState.server || 'Unknown MCP Server',
              toolName: part.tool,
              status: toolState.status || 'running',
              timestamp: toolState.time?.start || Date.now()
            }
            get().addMCPUsage(mcpUsage)
          }

          // Track Skill usage (Skill tool invocations)
          if (toolNameLower === 'skill') {
            const skillName = toolState.input?.skill || toolState.skillName || 'Unknown Skill'
            const skillUsage: SkillUsage = {
              id: part.callID || part.id,
              sessionId: part.sessionID,
              skillName,
              status: toolState.status || 'running',
              timestamp: toolState.time?.start || Date.now()
            }
            get().addSkillUsage(skillUsage)
          }

          // Extract todos from TodoWrite tool calls
          // ENHANCED: Support multiple sources and add detailed logging
          if (part.tool?.toLowerCase() === 'todowrite') {
            let todos: Todo[] | undefined

            // Priority 1: Extract from input (tool call parameters)
            if (toolState.input?.todos && Array.isArray(toolState.input.todos)) {
              todos = toolState.input.todos as Todo[]
            }
            // Priority 2: Extract from output (completed result)
            else if (toolState.output?.todos && Array.isArray(toolState.output.todos)) {
              todos = toolState.output.todos as Todo[]
            }

            // If we found todos, update immediately
            if (todos && todos.length > 0) {
              console.log('[InspectorStore] TodoWrite detected:', {
                toolId: part.id,
                todoCount: todos.length,
                status: toolState.status,
                todos: todos.map(t => ({ content: t.content, status: t.status }))
              })

              set({ todos })

              // Save to database immediately for persistence
              const sessionId = state.activeSessionId
              if (sessionId) {
                window.electronAPI.todo.saveBatch(sessionId, todos)
                  .then(() => console.log('[InspectorStore] Todos saved to DB successfully'))
                  .catch(err => console.error('[InspectorStore] Failed to save todos:', err))
              }
            } else {
              console.warn('[InspectorStore] TodoWrite detected but no todos found:', {
                toolId: part.id,
                hasInput: !!toolState.input,
                hasOutput: !!toolState.output,
                inputTodos: toolState.input?.todos,
                outputTodos: toolState.output?.todos
              })
            }
          }

          // Detect plan mode enter/exit
          if (toolNameLower === 'enterplanmode' || toolNameLower === 'plan' || toolNameLower === 'plan-enter') {
            if (toolState.status === 'completed') {
              set({ isPlanMode: true })
            }
          }
          if (toolNameLower === 'exitplanmode' || toolNameLower === 'plan-exit') {
            if (toolState.status === 'completed') {
              set({ isPlanMode: false })
            }
          }

          // Track files from write/edit tool calls as artifacts
          const toolName = part.tool?.toLowerCase()
          if ((toolName === 'write' || toolName === 'edit') && toolState.status === 'completed') {
            // API returns camelCase (filePath), fallback to snake_case and path for compatibility
            const filePath = toolState.input?.filePath || toolState.input?.file_path || toolState.input?.path
            if (filePath) {
              const filename = String(filePath).split('/').pop() || 'file'
              const ext = filename.split('.').pop()?.toLowerCase()
              const artifact: Artifact = {
                id: `file-${part.callID || part.id}`,
                sessionId: part.sessionID || state.activeSessionId || '',
                type: 'file',
                path: String(filePath),
                filename,
                mime: ext ? `text/${ext}` : 'text/plain',
                timestamp: Date.now()
              }
              get().addArtifact(artifact)
            }
          }
        }
        break

      case 'file.edited':
      case 'file.created':
      case 'file.updated':
      case 'file.deleted':
        // Track file changes
        const fileProps = event.properties
        if (fileProps?.path || fileProps?.file) {
          const path = fileProps.path || fileProps.file
          const changeType = event.type === 'file.created' ? 'created' :
                           event.type === 'file.deleted' ? 'deleted' : 'modified'

          const change: FileChange = {
            id: `fc-${Date.now()}`,
            sessionId: state.activeSessionId || '',
            path,
            changeType,
            timestamp: Date.now()
          }
          get().addFileChange(change)
        }
        break
    }
  }
}))

// Helper hooks for specific data
export function useTodos() {
  return useInspectorStore((state) => state.todos)
}

export function useArtifacts() {
  return useInspectorStore((state) => state.artifacts)
}

export function useToolUsage() {
  return useInspectorStore((state) => state.toolUsage)
}

export function useFileChanges() {
  return useInspectorStore((state) => state.fileChanges)
}

export function useMCPUsage() {
  return useInspectorStore((state) => state.mcpUsage)
}

export function useSkillUsage() {
  return useInspectorStore((state) => state.skillUsage)
}

export function useIsPlanMode() {
  return useInspectorStore((state) => state.isPlanMode)
}

// Progress stats for summary display
export function useTodoStats() {
  const todos = useInspectorStore((state) => state.todos)
  const completed = todos.filter(t => t.status === 'completed').length
  const total = todos.length
  const inProgress = todos.filter(t => t.status === 'in_progress').length

  return {
    completed,
    total,
    inProgress,
    percent: total > 0 ? Math.round((completed / total) * 100) : 0,
    hasActivity: inProgress > 0
  }
}
