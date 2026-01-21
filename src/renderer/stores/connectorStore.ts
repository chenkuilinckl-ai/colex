import { create } from 'zustand'
import type { MCPServerConfig, MCPServerRuntime, MCPPresetType } from '@shared/types/mcp'

// Extended MCP server with runtime info for display
export interface MCPServerWithRuntime {
  id: string
  name: string
  type: MCPPresetType
  runMode: 'local' | 'remote'
  command?: string[]
  args?: string[]
  environment?: Record<string, string>
  remoteUrl?: string
  remoteHeaders?: Record<string, string>
  assignedPort?: number
  enabled: boolean
  autoStart: boolean
  createdAt: string
  updatedAt: string
  // Runtime info
  runtime: {
    status: 'stopped' | 'starting' | 'running' | 'error' | 'connected'
    pid?: number
    port?: number
    lastError?: string
    connectedToOpenCode: boolean
    startedAt?: string
  }
}

interface ConnectorState {
  servers: MCPServerWithRuntime[]
  isLoading: boolean
  error: string | null

  // Actions
  loadServers: () => Promise<void>
  addServer: (config: Partial<MCPServerConfig>) => Promise<void>
  updateServer: (config: MCPServerConfig) => Promise<void>
  deleteServer: (serverId: string) => Promise<void>
  startServer: (serverId: string) => Promise<void>
  stopServer: (serverId: string) => Promise<void>
  restartServer: (serverId: string) => Promise<void>
  toggleServer: (serverId: string, enabled: boolean) => Promise<void>
  refreshRuntime: () => Promise<void>
}

export const useConnectorStore = create<ConnectorState>((set, get) => ({
  servers: [],
  isLoading: false,
  error: null,

  loadServers: async () => {
    set({ isLoading: true, error: null })
    try {
      // Get server configs from database via MCP API
      const configs = await window.electronAPI.mcp.list()
      console.log('Loaded MCP server configs:', configs)

      // Get runtime status for all servers
      const runtimes = await window.electronAPI.mcp.runtimeAll()
      console.log('Loaded MCP runtime status:', runtimes)

      // Merge configs with runtime status
      const servers: MCPServerWithRuntime[] = configs.map((config: MCPServerConfig) => ({
        ...config,
        runtime: runtimes[config.id] || {
          id: config.id,
          status: 'stopped',
          connectedToOpenCode: false
        }
      }))

      set({ servers, isLoading: false })
    } catch (error) {
      console.error('Failed to load MCP servers:', error)
      set({ error: String(error), isLoading: false })
    }
  },

  addServer: async (config) => {
    set({ isLoading: true, error: null })
    try {
      // Generate ID if not provided
      const id = config.id || crypto.randomUUID()
      const now = new Date().toISOString()

      const serverConfig: MCPServerConfig = {
        id,
        name: config.name || 'New Server',
        type: config.type || 'custom',
        runMode: config.runMode || 'local',
        command: config.command,
        args: config.args,
        environment: config.environment,
        remoteUrl: config.remoteUrl,
        remoteHeaders: config.remoteHeaders,
        assignedPort: config.assignedPort,
        enabled: config.enabled ?? true,
        autoStart: config.autoStart ?? true,
        createdAt: config.createdAt || now,
        updatedAt: now
      }

      await window.electronAPI.mcp.add(serverConfig)

      // Reload to get updated list
      await get().loadServers()
    } catch (error) {
      console.error('Failed to add MCP server:', error)
      set({ error: String(error), isLoading: false })
    }
  },

  updateServer: async (config) => {
    set({ isLoading: true, error: null })
    try {
      await window.electronAPI.mcp.update({
        ...config,
        updatedAt: new Date().toISOString()
      })

      // Reload to get updated list
      await get().loadServers()
    } catch (error) {
      console.error('Failed to update MCP server:', error)
      set({ error: String(error), isLoading: false })
    }
  },

  deleteServer: async (serverId) => {
    set({ isLoading: true, error: null })
    try {
      await window.electronAPI.mcp.delete(serverId)

      // Remove from local state immediately
      set((state) => ({
        servers: state.servers.filter((s) => s.id !== serverId),
        isLoading: false
      }))
    } catch (error) {
      console.error('Failed to delete MCP server:', error)
      set({ error: String(error), isLoading: false })
    }
  },

  startServer: async (serverId) => {
    set({ error: null })
    try {
      // Update local state to show starting
      set((state) => ({
        servers: state.servers.map((s) =>
          s.id === serverId
            ? { ...s, runtime: { ...s.runtime, status: 'starting' as const } }
            : s
        )
      }))

      const result = await window.electronAPI.mcp.start(serverId)

      if (!result.success) {
        throw new Error(result.error || 'Failed to start server')
      }

      // Refresh runtime status
      await get().refreshRuntime()
    } catch (error) {
      console.error('Failed to start MCP server:', error)
      set((state) => ({
        servers: state.servers.map((s) =>
          s.id === serverId
            ? {
                ...s,
                runtime: {
                  ...s.runtime,
                  status: 'error' as const,
                  lastError: String(error)
                }
              }
            : s
        ),
        error: String(error)
      }))
    }
  },

  stopServer: async (serverId) => {
    set({ error: null })
    try {
      await window.electronAPI.mcp.stop(serverId)

      // Update local state to show stopped
      set((state) => ({
        servers: state.servers.map((s) =>
          s.id === serverId
            ? {
                ...s,
                runtime: { ...s.runtime, status: 'stopped' as const, connectedToOpenCode: false }
              }
            : s
        )
      }))
    } catch (error) {
      console.error('Failed to stop MCP server:', error)
      set({ error: String(error) })
    }
  },

  restartServer: async (serverId) => {
    set({ error: null })
    try {
      // Update local state to show restarting
      set((state) => ({
        servers: state.servers.map((s) =>
          s.id === serverId
            ? { ...s, runtime: { ...s.runtime, status: 'starting' as const } }
            : s
        )
      }))

      const result = await window.electronAPI.mcp.restart(serverId)

      if (!result.success) {
        throw new Error(result.error || 'Failed to restart server')
      }

      // Refresh runtime status
      await get().refreshRuntime()
    } catch (error) {
      console.error('Failed to restart MCP server:', error)
      set({ error: String(error) })
      // Refresh to get actual status
      await get().refreshRuntime()
    }
  },

  toggleServer: async (serverId, enabled) => {
    set({ error: null })
    try {
      await window.electronAPI.mcp.enable(serverId, enabled)

      // Update local state
      set((state) => ({
        servers: state.servers.map((s) =>
          s.id === serverId
            ? {
                ...s,
                enabled,
                runtime: enabled
                  ? { ...s.runtime, status: 'starting' as const }
                  : { ...s.runtime, status: 'stopped' as const, connectedToOpenCode: false }
              }
            : s
        )
      }))

      // Refresh to get actual status after toggle
      setTimeout(() => get().refreshRuntime(), 2000)
    } catch (error) {
      console.error('Failed to toggle MCP server:', error)
      set({ error: String(error) })
    }
  },

  refreshRuntime: async () => {
    try {
      const runtimes = await window.electronAPI.mcp.runtimeAll()

      set((state) => ({
        servers: state.servers.map((s) => ({
          ...s,
          runtime: runtimes[s.id] || {
            id: s.id,
            status: 'stopped',
            connectedToOpenCode: false
          }
        }))
      }))
    } catch (error) {
      console.error('Failed to refresh MCP runtime status:', error)
    }
  }
}))

// Re-export types for backward compatibility
export type { MCPServerConfig, MCPServerRuntime, MCPPresetType }
