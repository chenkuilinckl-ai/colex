import { contextBridge, ipcRenderer } from 'electron'

// Types for the exposed API
export interface ElectronAPI {
  docker: {
    check: () => Promise<boolean>
    start: (projectPath: string) => Promise<{ success: boolean; serverUrl?: string; error?: string }>
    stop: () => Promise<void>
    status: () => Promise<'running' | 'stopped' | 'not_found'>
  }
  session: {
    create: (title?: string, projectPath?: string) => Promise<any>
    list: () => Promise<any[]>
    chat: (params: { sessionId: string; message: string; modelId: string; providerId: string }) => Promise<any>
    abort: (sessionId: string) => Promise<void>
    onEvent: (callback: (event: any) => void) => () => void
  }
  question: {
    list: () => Promise<any[]>
    reply: (requestId: string, answers: string[][]) => Promise<boolean>
    reject: (requestId: string) => Promise<boolean>
  }
  skill: {
    list: () => Promise<any[]>
    active: () => Promise<any[]>
    match: (message: string) => Promise<any[]>
    save: (skill: any) => Promise<void>
    delete: (skillId: string) => Promise<void>
  }
  fileChange: {
    save: (change: any) => Promise<void>
    list: (sessionId: string) => Promise<any[]>
  }
  toolCall: {
    save: (toolCall: any) => Promise<void>
    list: (sessionId: string) => Promise<any[]>
  }
  artifact: {
    save: (artifact: any) => Promise<number>
    list: (sessionId: string) => Promise<any[]>
  }
  message: {
    save: (message: any) => Promise<void>
    list: (sessionId: string) => Promise<any[]>
    delete: (messageId: string) => Promise<void>
  }
  todo: {
    save: (todo: any) => Promise<void>
    saveBatch: (sessionId: string, todos: any[]) => Promise<void>
    list: (sessionId: string) => Promise<any[]>
    delete: (todoId: string) => Promise<void>
  }
  connector: {
    list: () => Promise<any[]>
    save: (connector: any) => Promise<void>
    delete: (connectorId: string) => Promise<void>
  }
  file: {
    selectFolder: () => Promise<string | null>
    selectFile: () => Promise<{ name: string; path: string; size: number; content?: string } | null>
    copyToWorkspace: (sourcePath: string, workspacePath: string) => Promise<string | null>
    readContent: (path: string) => Promise<string | null>
    readFromDocker: (containerPath: string) => Promise<string | null>
    downloadFromDocker: (containerPath: string, workspacePath: string) => Promise<{ localPath: string; relativePath: string; size: number } | null>
    listDocker: (containerPath: string) => Promise<string | null>
    openInEditor: (path: string) => Promise<void>
    revealInFolder: (path: string) => Promise<void>
  }
  config: {
    providers: () => Promise<any>
    isServiceReady: () => Promise<boolean>
    setAuth: (data: { providerId: string; apiKey: string; baseUrl?: string }) => Promise<void>
    testConnection: () => Promise<boolean>
    getApiKeys: () => Promise<{ apiKeys: Record<string, string>; baseUrls: Record<string, string> }>
    saveApiKeys: (data: { apiKeys: Record<string, string>; baseUrls: Record<string, string> }) => Promise<void>
  }
  opencode: {
    getMCPConfig: () => Promise<Record<string, any> | null>
    updateMCPConfig: (config: Record<string, any>) => Promise<void>
    getMCPStatus: () => Promise<Record<string, any>[]>
    addMCPServer: (name: string, config: Record<string, any>) => Promise<boolean>
    connectMCPServer: (name: string) => Promise<boolean>
    disconnectMCPServer: (name: string) => Promise<boolean>
  }
  mcp: {
    list: () => Promise<any[]>
    get: (serverId: string) => Promise<any | null>
    add: (config: any) => Promise<void>
    update: (config: any) => Promise<{ success: boolean }>
    delete: (serverId: string) => Promise<void>
    start: (serverId: string) => Promise<{ success: boolean; error?: string }>
    stop: (serverId: string) => Promise<{ success: boolean }>
    restart: (serverId: string) => Promise<{ success: boolean; error?: string }>
    enable: (serverId: string, enabled: boolean) => Promise<{ success: boolean }>
    runtime: (serverId: string) => Promise<any | null>
    runtimeAll: () => Promise<Record<string, any>>
  }
  app: {
    getPath: (name: 'userData' | 'downloads' | 'documents') => Promise<string>
  }
  agent: {
    list: () => Promise<any[]>
    get: (agentId: string) => Promise<any | null>
    active: () => Promise<any[]>
    save: (agent: any) => Promise<void>
    delete: (agentId: string) => Promise<void>
    updateStatus: (agentId: string, status: 'active' | 'inactive') => Promise<void>
  }
  permission: {
    grant: (path: string, level: 'read' | 'read-write' | 'full', sessionId?: string) => Promise<any>
    revoke: (path: string) => Promise<void>
    update: (path: string, newLevel: 'read' | 'read-write' | 'full') => Promise<any>
    list: () => Promise<any[]>
    check: (path: string, operation: 'read' | 'write' | 'delete' | 'list') => Promise<{ allowed: boolean; permission?: any; reason?: string }>
    validate: (path: string) => Promise<boolean>
    request: (path: string, level: 'read' | 'read-write' | 'full', reason?: string) => Promise<any>
    resolve: (requestId: string, granted: boolean, grantedLevel?: 'read' | 'read-write' | 'full') => Promise<any>
    pending: () => Promise<any[]>
    clear: () => Promise<void>
    getMountable: () => Promise<Array<{ path: string; accessLevel: 'read' | 'read-write' | 'full' }>>
    selectFolder: (defaultLevel?: 'read' | 'read-write' | 'full') => Promise<{ path: string; suggestedLevel: 'read' | 'read-write' | 'full' } | null>
    applyToDocker: () => Promise<{ applied: boolean; newPort?: string; reason?: string }>
    onChanged: (callback: (event: any) => void) => () => void
    onRequest: (callback: (request: any) => void) => () => void
  }
}

const electronAPI: ElectronAPI = {
  docker: {
    check: () => ipcRenderer.invoke('docker:check'),
    start: (projectPath) => ipcRenderer.invoke('docker:start', projectPath),
    stop: () => ipcRenderer.invoke('docker:stop'),
    status: () => ipcRenderer.invoke('docker:status')
  },
  session: {
    create: (title, projectPath) => ipcRenderer.invoke('session:create', title, projectPath),
    list: () => ipcRenderer.invoke('session:list'),
    chat: (params) => ipcRenderer.invoke('session:chat', params),
    abort: (sessionId) => ipcRenderer.invoke('session:abort', sessionId),
    onEvent: (callback) => {
      const handler = (_: any, event: any) => callback(event)
      ipcRenderer.on('session:event', handler)
      return () => ipcRenderer.removeListener('session:event', handler)
    }
  },
  question: {
    list: () => ipcRenderer.invoke('question:list'),
    reply: (requestId, answers) => ipcRenderer.invoke('question:reply', requestId, answers),
    reject: (requestId) => ipcRenderer.invoke('question:reject', requestId)
  },
  skill: {
    list: () => ipcRenderer.invoke('skill:list'),
    active: () => ipcRenderer.invoke('skill:active'),
    match: (message) => ipcRenderer.invoke('skill:match', message),
    save: (skill) => ipcRenderer.invoke('skill:save', skill),
    delete: (skillId) => ipcRenderer.invoke('skill:delete', skillId)
  },
  fileChange: {
    save: (change) => ipcRenderer.invoke('fileChange:save', change),
    list: (sessionId) => ipcRenderer.invoke('fileChange:list', sessionId)
  },
  toolCall: {
    save: (toolCall) => ipcRenderer.invoke('toolCall:save', toolCall),
    list: (sessionId) => ipcRenderer.invoke('toolCall:list', sessionId)
  },
  artifact: {
    save: (artifact) => ipcRenderer.invoke('artifact:save', artifact),
    list: (sessionId) => ipcRenderer.invoke('artifact:list', sessionId)
  },
  message: {
    save: (message) => ipcRenderer.invoke('message:save', message),
    list: (sessionId) => ipcRenderer.invoke('message:list', sessionId),
    delete: (messageId) => ipcRenderer.invoke('message:delete', messageId)
  },
  todo: {
    save: (todo) => ipcRenderer.invoke('todo:save', todo),
    saveBatch: (sessionId, todos) => ipcRenderer.invoke('todo:saveBatch', sessionId, todos),
    list: (sessionId) => ipcRenderer.invoke('todo:list', sessionId),
    delete: (todoId) => ipcRenderer.invoke('todo:delete', todoId)
  },
  connector: {
    list: () => ipcRenderer.invoke('connector:list'),
    save: (connector) => ipcRenderer.invoke('connector:save', connector),
    delete: (connectorId) => ipcRenderer.invoke('connector:delete', connectorId)
  },
  file: {
    selectFolder: () => ipcRenderer.invoke('file:selectFolder'),
    selectFile: () => ipcRenderer.invoke('file:selectFile'),
    copyToWorkspace: (sourcePath, workspacePath) => ipcRenderer.invoke('file:copyToWorkspace', sourcePath, workspacePath),
    readContent: (path) => ipcRenderer.invoke('file:readContent', path),
    readFromDocker: (containerPath) => ipcRenderer.invoke('file:readFromDocker', containerPath),
    downloadFromDocker: (containerPath, workspacePath) => ipcRenderer.invoke('file:downloadFromDocker', containerPath, workspacePath),
    listDocker: (containerPath) => ipcRenderer.invoke('file:listDocker', containerPath),
    openInEditor: (path) => ipcRenderer.invoke('file:openInEditor', path),
    revealInFolder: (path) => ipcRenderer.invoke('file:revealInFolder', path)
  },
  config: {
    providers: () => ipcRenderer.invoke('config:providers'),
    isServiceReady: () => ipcRenderer.invoke('config:isServiceReady'),
    setAuth: (data) => ipcRenderer.invoke('config:setAuth', data),
    testConnection: () => ipcRenderer.invoke('config:testConnection'),
    getApiKeys: () => ipcRenderer.invoke('config:getApiKeys'),
    saveApiKeys: (data) => ipcRenderer.invoke('config:saveApiKeys', data)
  },
  opencode: {
    getMCPConfig: () => ipcRenderer.invoke('opencode:getMCPConfig'),
    updateMCPConfig: (config) => ipcRenderer.invoke('opencode:updateMCPConfig', config),
    getMCPStatus: () => ipcRenderer.invoke('opencode:getMCPStatus'),
    addMCPServer: (name, config) => ipcRenderer.invoke('opencode:addMCPServer', name, config),
    connectMCPServer: (name) => ipcRenderer.invoke('opencode:connectMCPServer', name),
    disconnectMCPServer: (name) => ipcRenderer.invoke('opencode:disconnectMCPServer', name)
  },
  mcp: {
    list: () => ipcRenderer.invoke('mcp:list'),
    get: (serverId) => ipcRenderer.invoke('mcp:get', serverId),
    add: (config) => ipcRenderer.invoke('mcp:add', config),
    update: (config) => ipcRenderer.invoke('mcp:update', config),
    delete: (serverId) => ipcRenderer.invoke('mcp:delete', serverId),
    start: (serverId) => ipcRenderer.invoke('mcp:start', serverId),
    stop: (serverId) => ipcRenderer.invoke('mcp:stop', serverId),
    restart: (serverId) => ipcRenderer.invoke('mcp:restart', serverId),
    enable: (serverId, enabled) => ipcRenderer.invoke('mcp:enable', serverId, enabled),
    runtime: (serverId) => ipcRenderer.invoke('mcp:runtime', serverId),
    runtimeAll: () => ipcRenderer.invoke('mcp:runtimeAll')
  },
  app: {
    getPath: (name) => ipcRenderer.invoke('app:getPath', name)
  },
  agent: {
    list: () => ipcRenderer.invoke('agent:list'),
    get: (agentId) => ipcRenderer.invoke('agent:get', agentId),
    active: () => ipcRenderer.invoke('agent:active'),
    save: (agent) => ipcRenderer.invoke('agent:save', agent),
    delete: (agentId) => ipcRenderer.invoke('agent:delete', agentId),
    updateStatus: (agentId, status) => ipcRenderer.invoke('agent:updateStatus', agentId, status)
  },
  permission: {
    grant: (path, level, sessionId) => ipcRenderer.invoke('permission:grant', path, level, sessionId),
    revoke: (path) => ipcRenderer.invoke('permission:revoke', path),
    update: (path, newLevel) => ipcRenderer.invoke('permission:update', path, newLevel),
    list: () => ipcRenderer.invoke('permission:list'),
    check: (path, operation) => ipcRenderer.invoke('permission:check', path, operation),
    validate: (path) => ipcRenderer.invoke('permission:validate', path),
    request: (path, level, reason) => ipcRenderer.invoke('permission:request', path, level, reason),
    resolve: (requestId, granted, grantedLevel) => ipcRenderer.invoke('permission:resolve', requestId, granted, grantedLevel),
    pending: () => ipcRenderer.invoke('permission:pending'),
    clear: () => ipcRenderer.invoke('permission:clear'),
    getMountable: () => ipcRenderer.invoke('permission:getMountable'),
    selectFolder: (defaultLevel) => ipcRenderer.invoke('permission:selectFolder', defaultLevel),
    applyToDocker: () => ipcRenderer.invoke('permission:applyToDocker'),
    onChanged: (callback) => {
      const handler = (_: any, event: any) => callback(event)
      ipcRenderer.on('permission:changed', handler)
      return () => ipcRenderer.removeListener('permission:changed', handler)
    },
    onRequest: (callback) => {
      const handler = (_: any, request: any) => callback(request)
      ipcRenderer.on('permission:request', handler)
      return () => ipcRenderer.removeListener('permission:request', handler)
    }
  },
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)
