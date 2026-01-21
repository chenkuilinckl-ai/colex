import { contextBridge, ipcRenderer } from "electron";
const electronAPI = {
  docker: {
    check: () => ipcRenderer.invoke("docker:check"),
    start: (projectPath) => ipcRenderer.invoke("docker:start", projectPath),
    stop: () => ipcRenderer.invoke("docker:stop"),
    status: () => ipcRenderer.invoke("docker:status")
  },
  session: {
    create: (title, projectPath) => ipcRenderer.invoke("session:create", title, projectPath),
    list: () => ipcRenderer.invoke("session:list"),
    chat: (params) => ipcRenderer.invoke("session:chat", params),
    abort: (sessionId) => ipcRenderer.invoke("session:abort", sessionId),
    onEvent: (callback) => {
      const handler = (_, event) => callback(event);
      ipcRenderer.on("session:event", handler);
      return () => ipcRenderer.removeListener("session:event", handler);
    }
  },
  question: {
    list: () => ipcRenderer.invoke("question:list"),
    reply: (requestId, answers) => ipcRenderer.invoke("question:reply", requestId, answers),
    reject: (requestId) => ipcRenderer.invoke("question:reject", requestId)
  },
  skill: {
    list: () => ipcRenderer.invoke("skill:list"),
    active: () => ipcRenderer.invoke("skill:active"),
    match: (message) => ipcRenderer.invoke("skill:match", message),
    save: (skill) => ipcRenderer.invoke("skill:save", skill),
    delete: (skillId) => ipcRenderer.invoke("skill:delete", skillId)
  },
  fileChange: {
    save: (change) => ipcRenderer.invoke("fileChange:save", change),
    list: (sessionId) => ipcRenderer.invoke("fileChange:list", sessionId)
  },
  toolCall: {
    save: (toolCall) => ipcRenderer.invoke("toolCall:save", toolCall),
    list: (sessionId) => ipcRenderer.invoke("toolCall:list", sessionId)
  },
  artifact: {
    save: (artifact) => ipcRenderer.invoke("artifact:save", artifact),
    list: (sessionId) => ipcRenderer.invoke("artifact:list", sessionId)
  },
  message: {
    save: (message) => ipcRenderer.invoke("message:save", message),
    list: (sessionId) => ipcRenderer.invoke("message:list", sessionId),
    delete: (messageId) => ipcRenderer.invoke("message:delete", messageId)
  },
  todo: {
    save: (todo) => ipcRenderer.invoke("todo:save", todo),
    saveBatch: (sessionId, todos) => ipcRenderer.invoke("todo:saveBatch", sessionId, todos),
    list: (sessionId) => ipcRenderer.invoke("todo:list", sessionId),
    delete: (todoId) => ipcRenderer.invoke("todo:delete", todoId)
  },
  connector: {
    list: () => ipcRenderer.invoke("connector:list"),
    save: (connector) => ipcRenderer.invoke("connector:save", connector),
    delete: (connectorId) => ipcRenderer.invoke("connector:delete", connectorId)
  },
  file: {
    selectFolder: () => ipcRenderer.invoke("file:selectFolder"),
    selectFile: () => ipcRenderer.invoke("file:selectFile"),
    copyToWorkspace: (sourcePath, workspacePath) => ipcRenderer.invoke("file:copyToWorkspace", sourcePath, workspacePath),
    readContent: (path) => ipcRenderer.invoke("file:readContent", path),
    readFromDocker: (containerPath) => ipcRenderer.invoke("file:readFromDocker", containerPath),
    downloadFromDocker: (containerPath, workspacePath) => ipcRenderer.invoke("file:downloadFromDocker", containerPath, workspacePath),
    listDocker: (containerPath) => ipcRenderer.invoke("file:listDocker", containerPath),
    openInEditor: (path) => ipcRenderer.invoke("file:openInEditor", path),
    revealInFolder: (path) => ipcRenderer.invoke("file:revealInFolder", path)
  },
  config: {
    providers: () => ipcRenderer.invoke("config:providers"),
    isServiceReady: () => ipcRenderer.invoke("config:isServiceReady"),
    setAuth: (data) => ipcRenderer.invoke("config:setAuth", data),
    testConnection: () => ipcRenderer.invoke("config:testConnection"),
    getApiKeys: () => ipcRenderer.invoke("config:getApiKeys"),
    saveApiKeys: (data) => ipcRenderer.invoke("config:saveApiKeys", data)
  },
  opencode: {
    getMCPConfig: () => ipcRenderer.invoke("opencode:getMCPConfig"),
    updateMCPConfig: (config) => ipcRenderer.invoke("opencode:updateMCPConfig", config),
    getMCPStatus: () => ipcRenderer.invoke("opencode:getMCPStatus"),
    addMCPServer: (name, config) => ipcRenderer.invoke("opencode:addMCPServer", name, config),
    connectMCPServer: (name) => ipcRenderer.invoke("opencode:connectMCPServer", name),
    disconnectMCPServer: (name) => ipcRenderer.invoke("opencode:disconnectMCPServer", name)
  },
  mcp: {
    list: () => ipcRenderer.invoke("mcp:list"),
    get: (serverId) => ipcRenderer.invoke("mcp:get", serverId),
    add: (config) => ipcRenderer.invoke("mcp:add", config),
    update: (config) => ipcRenderer.invoke("mcp:update", config),
    delete: (serverId) => ipcRenderer.invoke("mcp:delete", serverId),
    start: (serverId) => ipcRenderer.invoke("mcp:start", serverId),
    stop: (serverId) => ipcRenderer.invoke("mcp:stop", serverId),
    restart: (serverId) => ipcRenderer.invoke("mcp:restart", serverId),
    enable: (serverId, enabled) => ipcRenderer.invoke("mcp:enable", serverId, enabled),
    runtime: (serverId) => ipcRenderer.invoke("mcp:runtime", serverId),
    runtimeAll: () => ipcRenderer.invoke("mcp:runtimeAll")
  },
  app: {
    getPath: (name) => ipcRenderer.invoke("app:getPath", name)
  },
  agent: {
    list: () => ipcRenderer.invoke("agent:list"),
    get: (agentId) => ipcRenderer.invoke("agent:get", agentId),
    active: () => ipcRenderer.invoke("agent:active"),
    save: (agent) => ipcRenderer.invoke("agent:save", agent),
    delete: (agentId) => ipcRenderer.invoke("agent:delete", agentId),
    updateStatus: (agentId, status) => ipcRenderer.invoke("agent:updateStatus", agentId, status)
  },
  permission: {
    grant: (path, level, sessionId) => ipcRenderer.invoke("permission:grant", path, level, sessionId),
    revoke: (path) => ipcRenderer.invoke("permission:revoke", path),
    update: (path, newLevel) => ipcRenderer.invoke("permission:update", path, newLevel),
    list: () => ipcRenderer.invoke("permission:list"),
    check: (path, operation) => ipcRenderer.invoke("permission:check", path, operation),
    validate: (path) => ipcRenderer.invoke("permission:validate", path),
    request: (path, level, reason) => ipcRenderer.invoke("permission:request", path, level, reason),
    resolve: (requestId, granted, grantedLevel) => ipcRenderer.invoke("permission:resolve", requestId, granted, grantedLevel),
    pending: () => ipcRenderer.invoke("permission:pending"),
    clear: () => ipcRenderer.invoke("permission:clear"),
    getMountable: () => ipcRenderer.invoke("permission:getMountable"),
    selectFolder: (defaultLevel) => ipcRenderer.invoke("permission:selectFolder", defaultLevel),
    applyToDocker: () => ipcRenderer.invoke("permission:applyToDocker"),
    onChanged: (callback) => {
      const handler = (_, event) => callback(event);
      ipcRenderer.on("permission:changed", handler);
      return () => ipcRenderer.removeListener("permission:changed", handler);
    },
    onRequest: (callback) => {
      const handler = (_, request) => callback(request);
      ipcRenderer.on("permission:request", handler);
      return () => ipcRenderer.removeListener("permission:request", handler);
    }
  }
};
contextBridge.exposeInMainWorld("electronAPI", electronAPI);
