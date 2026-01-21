import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { DockerController } from './services/dockerController'
import { DatabaseService } from './services/database'
import { OpenCodeService } from './services/opencodeClient'
import { EventStreamService } from './services/eventStream'
import { MCPManager } from './services/mcpManager'
import { getPermissionManager, resetPermissionManager } from './services/folderPermission'
import { syncSkillFile, removeSkillFile, getGlobalSkillDir, setProjectSkillDir, getActiveSkillDirPath } from './services/skillFileManager'
import { DEFAULT_SYSTEM_PROMPT } from '../shared/constants/systemPrompts'
import type { AccessLevel, FileOperation } from '../shared/types/permission'

let mainWindow: BrowserWindow | null = null
const dockerController = new DockerController()
const database = new DatabaseService()
let opencodeService: OpenCodeService | null = null
let eventStreamService: EventStreamService | null = null
let mcpManager: MCPManager | null = null

// Provider ID mapping to OpenCode provider IDs
const PROVIDER_ID_MAP: Record<string, string> = {
  google: 'google',
  openai: 'openai',
  anthropic: 'anthropic',
  'openai-compatible': 'openai-compatible'
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    center: true,
    show: false,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 18 },
    autoHideMenuBar: true,
    backgroundColor: '#fafafa',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // Load the renderer
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Initialize services
async function initializeServices(): Promise<void> {
  // Initialize database
  await database.initialize()
  console.log('Database initialized')

  // Sync all active skills to file system
  const skills = await database.getSkills()
  const activeSkills = skills.filter(s => s.status === 'active')
  console.log(`[Startup] Syncing ${activeSkills.length} active skills to file system`)
  for (const skill of activeSkills) {
    try {
      await syncSkillFile(skill)
      console.log(`[Startup] Synced skill: ${skill.name}`)
    } catch (error) {
      console.error(`[Startup] Failed to sync skill ${skill.name}:`, error)
    }
  }

  // Check Docker availability
  const dockerAvailable = await dockerController.checkDocker()
  if (!dockerAvailable) {
    dialog.showErrorBox(
      'Docker Not Found',
      'Legal Cowork requires Docker to run. Please install Docker Desktop and try again.'
    )
  }
}

// Sync saved API keys to OpenCode server after it starts
async function syncAuthToServer(): Promise<void> {
  if (!opencodeService) {
    console.log('Cannot sync auth: OpenCode service not initialized')
    return
  }

  try {
    const { apiKeys, baseUrls } = await database.getApiKeys()
    console.log('Syncing API keys to OpenCode server...')

    for (const [providerId, apiKey] of Object.entries(apiKeys)) {
      if (apiKey && apiKey.length > 0) {
        const opencodeProviderId = PROVIDER_ID_MAP[providerId] || providerId
        const baseUrl = baseUrls?.[providerId]

        try {
          await opencodeService.setAuth(opencodeProviderId, apiKey, baseUrl)
          console.log(`  - ${opencodeProviderId}: configured`)
        } catch (error) {
          console.error(`  - ${opencodeProviderId}: failed - ${error}`)
        }
      }
    }

    console.log('Auth sync completed')
  } catch (error) {
    console.error('Failed to sync auth to server:', error)
  }
}

// IPC Handlers
function setupIpcHandlers(): void {
  // Docker handlers
  ipcMain.handle('docker:check', async () => {
    return dockerController.checkDocker()
  })

  ipcMain.handle('docker:start', async (_, projectPath: string) => {
    try {
      // Set project skill directory for this workspace
      setProjectSkillDir(projectPath)

      // Sync all active skills to project directory
      const skills = await database.getSkills()
      const activeSkills = skills.filter(s => s.status === 'active')
      console.log(`[Workspace Start] Syncing ${activeSkills.length} active skills to project: ${projectPath}`)
      for (const skill of activeSkills) {
        try {
          await syncSkillFile(skill)
        } catch (error) {
          console.error(`[Workspace Start] Failed to sync skill ${skill.name}:`, error)
        }
      }
      console.log(`[Workspace Start] Skills synced to: ${getActiveSkillDirPath()}`)

      // Get API keys to pass to container
      const envVars = await database.getDockerEnvVars()

      // Check if at least one API key is configured
      const hasApiKey = Object.values(envVars).some((v) => v && v.length > 0)
      if (!hasApiKey) {
        return {
          success: false,
          error: '请先在设置中配置至少一个 API Key'
        }
      }

      // Get MCP server configurations to pass to container
      const mcpConfigs = await database.getMCPServers()
      const mcpConfigJson = JSON.stringify(mcpConfigs)
      envVars['MCP_SERVERS_CONFIG'] = mcpConfigJson

      const port = await dockerController.startContainer(projectPath, envVars)
      const serverUrl = `http://localhost:${port}`

      // Initialize OpenCode service
      opencodeService = new OpenCodeService(serverUrl)
      eventStreamService = new EventStreamService(serverUrl)

      // Sync saved API keys to OpenCode server
      // This ensures the server knows about our API keys
      await syncAuthToServer()

      // Initialize and start MCP Manager
      mcpManager = new MCPManager(database, dockerController)
      await mcpManager.initialize()
      await mcpManager.onDockerStarted(parseInt(port), projectPath)
      console.log('MCP Manager initialized and started')

      // Start event stream
      if (mainWindow) {
        console.log('Starting event stream subscription...')
        eventStreamService.subscribe((event) => {
          // Log more details for message events
          if (event.type.startsWith('message.')) {
            console.log('Forwarding event to renderer:', event.type, JSON.stringify(event.properties || {}).slice(0, 300))
          } else {
            console.log('Forwarding event to renderer:', event.type)
          }

          mainWindow?.webContents.send('session:event', event)
        }).catch(err => {
          console.error('Event stream subscription failed:', err)
        })
      } else {
        console.warn('mainWindow is null, cannot start event stream')
      }

      return { success: true, serverUrl }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  })

  ipcMain.handle('docker:stop', async () => {
    // Stop MCP Manager
    if (mcpManager) {
      await mcpManager.shutdown()
      mcpManager = null
    }

    await dockerController.stopContainer()
    opencodeService = null
    eventStreamService?.unsubscribe()
    eventStreamService = null
  })

  ipcMain.handle('docker:status', async () => {
    return dockerController.getStatus()
  })

  // Session handlers
  ipcMain.handle('session:create', async (_, title?: string, projectPath?: string) => {
    if (!opencodeService) throw new Error('OpenCode service not initialized')
    const session = await opencodeService.createSession(title)
    // Save session with project path
    await database.saveSession({
      ...session,
      project_path: projectPath || null
    })
    return { ...session, project_path: projectPath || null }
  })

  ipcMain.handle('session:list', async () => {
    return database.getSessions()
  })

  ipcMain.handle('session:chat', async (_, { sessionId, message, modelId, providerId }) => {
    console.log('session:chat called', { sessionId, message: message.slice(0, 50), modelId, providerId })
    if (!opencodeService) throw new Error('OpenCode service not initialized')
    try {
      // Add system prompt to guide AI to use TodoWrite tool proactively
      await opencodeService.sendMessage(sessionId, message, modelId, providerId, DEFAULT_SYSTEM_PROMPT)
      console.log('session:chat completed successfully with system prompt')
    } catch (error: any) {
      // If session not found on server, create a new one and retry
      const errorStr = String(error)
      if (errorStr.includes('NotFoundError') || errorStr.includes('Resource not found')) {
        console.log('Session not found on server, creating new session...')
        try {
          // Create new session on server with same ID concept
          const newSession = await opencodeService.createSession()
          console.log('Created new server session:', newSession.id)

          // Update local database with new session ID
          await database.saveSession({
            id: newSession.id,
            title: newSession.title || 'New session',
            status: 'idle'
          })

          // Retry with new session
          await opencodeService.sendMessage(newSession.id, message, modelId, providerId, DEFAULT_SYSTEM_PROMPT)
          console.log('session:chat completed with new session and system prompt')

          // Return new session ID to update frontend
          return { newSessionId: newSession.id }
        } catch (retryError) {
          console.error('session:chat retry error:', retryError)
          throw retryError
        }
      }
      console.error('session:chat error:', error)
      throw error
    }
  })

  ipcMain.handle('session:abort', async (_, sessionId: string) => {
    if (!opencodeService) throw new Error('OpenCode service not initialized')
    return opencodeService.abortSession(sessionId)
  })

  // Question handlers (for interactive tool questions)
  ipcMain.handle('question:list', async () => {
    if (!opencodeService) throw new Error('OpenCode service not initialized')
    return opencodeService.listQuestions()
  })

  ipcMain.handle('question:reply', async (_, requestId: string, answers: string[][]) => {
    if (!opencodeService) throw new Error('OpenCode service not initialized')
    console.log('[Main] question:reply called:', { requestId, answers })
    return opencodeService.replyQuestion(requestId, answers)
  })

  ipcMain.handle('question:reject', async (_, requestId: string) => {
    if (!opencodeService) throw new Error('OpenCode service not initialized')
    return opencodeService.rejectQuestion(requestId)
  })

  // Skill handlers
  ipcMain.handle('skill:list', async () => {
    const skills = await database.getSkills()
    console.log('[skill:list] Loaded skills:', skills.length, skills.map(s => ({ id: s.id, name: s.name, status: s.status })))
    return skills
  })

  ipcMain.handle('skill:save', async (_, skill) => {
    console.log('[skill:save] Saving skill:', skill.id, skill.name, 'status:', skill.status)
    console.log('[skill:save] Triggers:', JSON.stringify(skill.triggers))

    // Save to database
    await database.saveSkill(skill)
    console.log('[skill:save] Skill saved to database')

    // Sync SKILL.md file based on status
    // If active, create/update SKILL.md; if not active, remove it
    await syncSkillFile(skill)
    console.log('[skill:save] Skill file synced, dir:', getActiveSkillDirPath())
  })

  ipcMain.handle('skill:delete', async (_, skillId: string) => {
    // Get skill info before deleting (need name to remove SKILL.md file)
    const skills = await database.getSkills()
    const skill = skills.find(s => s.id === skillId)

    if (skill) {
      // Remove SKILL.md file first
      await removeSkillFile(skill.name)
      console.log('[skill:delete] Removed SKILL.md for:', skill.name)
    }

    // Delete from database
    await database.deleteSkill(skillId)
    console.log('[skill:delete] Deleted skill from database:', skillId)
  })

  ipcMain.handle('skill:active', async () => {
    return database.getActiveSkills()
  })

  ipcMain.handle('skill:match', async (_, message: string) => {
    // Find skills that match the message based on triggers
    const skills = await database.getActiveSkills()
    console.log('[skill:match] Active skills count:', skills.length)
    console.log('[skill:match] Message to match:', message.slice(0, 100))

    const matched: any[] = []

    for (const skill of skills) {
      const triggers = skill.triggers || {}
      const keywords = triggers.keywords || []
      const patterns = triggers.patterns || []

      // Check keyword matches
      const messageLower = message.toLowerCase()
      const keywordMatch = keywords.some((kw: string) => messageLower.includes(kw.toLowerCase()))

      // Check regex pattern matches
      const patternMatch = patterns.some((pattern: string) => {
        try {
          return new RegExp(pattern, 'i').test(message)
        } catch {
          return false
        }
      })

      if (keywordMatch || patternMatch) {
        console.log('[skill:match] Matched skill:', skill.name, 'keywords:', keywords)
        matched.push(skill)
      }
    }

    console.log('[skill:match] Total matched:', matched.length)
    return matched
  })

  // File change tracking handlers
  ipcMain.handle('fileChange:save', async (_, change) => {
    return database.saveFileChange(change)
  })

  ipcMain.handle('fileChange:list', async (_, sessionId: string) => {
    return database.getFileChanges(sessionId)
  })

  // Tool call tracking handlers
  ipcMain.handle('toolCall:save', async (_, toolCall) => {
    return database.saveToolCall(toolCall)
  })

  ipcMain.handle('toolCall:list', async (_, sessionId: string) => {
    return database.getToolCalls(sessionId)
  })

  // Artifact handlers
  ipcMain.handle('artifact:save', async (_, artifact) => {
    return database.saveArtifact(artifact)
  })

  ipcMain.handle('artifact:list', async (_, sessionId: string) => {
    return database.getArtifacts(sessionId)
  })

  // Message handlers
  ipcMain.handle('message:save', async (_, message) => {
    return database.saveMessage(message)
  })

  ipcMain.handle('message:list', async (_, sessionId: string) => {
    return database.getMessages(sessionId)
  })

  ipcMain.handle('message:delete', async (_, messageId: string) => {
    return database.deleteMessage(messageId)
  })

  // Todo handlers
  ipcMain.handle('todo:save', async (_, todo) => {
    return database.saveTodo(todo)
  })

  ipcMain.handle('todo:saveBatch', async (_, sessionId: string, todos: any[]) => {
    return database.saveTodos(sessionId, todos)
  })

  ipcMain.handle('todo:list', async (_, sessionId: string) => {
    return database.getTodos(sessionId)
  })

  ipcMain.handle('todo:delete', async (_, todoId: string) => {
    return database.deleteTodo(todoId)
  })

  // Connector handlers
  ipcMain.handle('connector:list', async () => {
    return database.getConnectors()
  })

  ipcMain.handle('connector:save', async (_, connector) => {
    return database.saveConnector(connector)
  })

  ipcMain.handle('connector:delete', async (_, connectorId: string) => {
    return database.deleteConnector(connectorId)
  })

  // OpenCode MCP handlers
  ipcMain.handle('opencode:getMCPConfig', async () => {
    if (!opencodeService) {
      return null
    }
    return opencodeService.getMCPConfig()
  })

  ipcMain.handle('opencode:updateMCPConfig', async (_, config: Record<string, any>) => {
    if (!opencodeService) {
      throw new Error('OpenCode service not available')
    }
    return opencodeService.updateMCPConfig(config)
  })

  // OpenCode MCP API handlers (new)
  ipcMain.handle('opencode:getMCPStatus', async () => {
    if (!opencodeService) {
      return []
    }
    return opencodeService.getMCPStatus()
  })

  ipcMain.handle('opencode:addMCPServer', async (_, name: string, config: Record<string, any>) => {
    if (!opencodeService) {
      throw new Error('OpenCode service not available')
    }
    return opencodeService.addMCPServer(name, config)
  })

  ipcMain.handle('opencode:connectMCPServer', async (_, name: string) => {
    if (!opencodeService) {
      throw new Error('OpenCode service not available')
    }
    return opencodeService.connectMCPServer(name)
  })

  ipcMain.handle('opencode:disconnectMCPServer', async (_, name: string) => {
    if (!opencodeService) {
      throw new Error('OpenCode service not available')
    }
    return opencodeService.disconnectMCPServer(name)
  })

  // MCP Manager handlers (auto-management)
  ipcMain.handle('mcp:list', async () => {
    if (!mcpManager) {
      return database.getMCPServers()
    }
    return mcpManager.getServers()
  })

  ipcMain.handle('mcp:get', async (_, serverId: string) => {
    return database.getMCPServer(serverId)
  })

  ipcMain.handle('mcp:add', async (_, config: any) => {
    if (!mcpManager) {
      // If MCPManager not initialized, just save to database
      return database.saveMCPServer(config)
    }

    // Add the server config
    const savedConfig = await mcpManager.addServer(config)

    // If Docker is running and server should auto-start, start it now
    if (savedConfig.enabled && savedConfig.autoStart) {
      try {
        console.log(`[MCP] Auto-starting newly added server: ${savedConfig.name}`)
        await mcpManager.startServer(savedConfig.id)
      } catch (error: any) {
        console.error(`[MCP] Failed to auto-start ${savedConfig.name}:`, error.message)
        // Don't throw - the server is still added, just not running
      }
    }

    return savedConfig
  })

  ipcMain.handle('mcp:update', async (_, config: any) => {
    await database.saveMCPServer(config)
    // If server is running and config changed, restart it
    if (mcpManager) {
      const runtime = mcpManager.getRuntimeStatus(config.id)
      if (runtime && runtime.status === 'running') {
        await mcpManager.stopServer(config.id)
        await mcpManager.startServer(config.id)
      }
    }
    return { success: true }
  })

  ipcMain.handle('mcp:delete', async (_, serverId: string) => {
    if (mcpManager) {
      return mcpManager.removeServer(serverId)
    }
    return database.deleteMCPServer(serverId)
  })

  ipcMain.handle('mcp:start', async (_, serverId: string) => {
    if (!mcpManager) {
      return { success: false, error: 'MCP Manager not initialized' }
    }
    try {
      await mcpManager.startServer(serverId)
      return { success: true }
    } catch (error: any) {
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('mcp:stop', async (_, serverId: string) => {
    if (!mcpManager) {
      return { success: false, error: 'MCP Manager not initialized' }
    }
    try {
      await mcpManager.stopServer(serverId)
      return { success: true }
    } catch (error: any) {
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('mcp:restart', async (_, serverId: string) => {
    if (!mcpManager) {
      return { success: false, error: 'MCP Manager not initialized' }
    }
    try {
      await mcpManager.stopServer(serverId)
      await mcpManager.startServer(serverId)
      return { success: true }
    } catch (error: any) {
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('mcp:enable', async (_, serverId: string, enabled: boolean) => {
    await database.updateMCPServerEnabled(serverId, enabled)
    if (mcpManager) {
      if (enabled) {
        // Start server if Docker is running
        await mcpManager.startServer(serverId)
      } else {
        await mcpManager.stopServer(serverId)
      }
    }
    return { success: true }
  })

  ipcMain.handle('mcp:runtime', async (_, serverId: string) => {
    if (!mcpManager) {
      return null
    }
    return mcpManager.getRuntimeStatus(serverId)
  })

  ipcMain.handle('mcp:runtimeAll', async () => {
    if (!mcpManager) {
      return {}
    }
    return mcpManager.getAllRuntimeStatus()
  })

  // File handlers
  ipcMain.handle('file:selectFolder', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openDirectory']
    })
    return result.filePaths[0] || null
  })

  ipcMain.handle('file:selectFile', async () => {
    const { basename } = await import('path')
    const { stat, readFile } = await import('fs/promises')

    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openFile'],
      filters: [
        { name: 'Documents', extensions: ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'] },
        { name: 'Text Files', extensions: ['txt', 'md', 'json', 'js', 'ts', 'tsx', 'jsx', 'py', 'java', 'go', 'rs', 'c', 'cpp', 'h', 'hpp', 'css', 'html', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'sh', 'bash', 'zsh', 'sql', 'csv'] },
        { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp', 'ico'] },
        { name: 'Archives', extensions: ['zip', 'tar', 'gz', '7z', 'rar'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    })

    if (result.canceled || !result.filePaths[0]) {
      return null
    }

    const filePath = result.filePaths[0]
    const fileName = basename(filePath)

    // Get file size
    let size = 0
    try {
      const stats = await stat(filePath)
      size = stats.size
    } catch (error) {
      console.error('Failed to get file stats:', error)
    }

    // Try to read text content for supported file types (max 500KB)
    // This allows AI to access file content even if file is outside workspace
    const textExtensions = ['txt', 'md', 'json', 'js', 'ts', 'tsx', 'jsx', 'py', 'java', 'go', 'rs', 'c', 'cpp', 'h', 'hpp', 'css', 'html', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'sh', 'bash', 'zsh', 'sql', 'csv', 'log']
    const ext = fileName.split('.').pop()?.toLowerCase() || ''

    let content: string | undefined
    if (textExtensions.includes(ext)) {
      try {
        const buffer = await readFile(filePath)
        // Limit content size to prevent memory issues (max 500KB)
        if (buffer.length <= 500 * 1024) {
          content = buffer.toString('utf-8')
        } else {
          content = buffer.slice(0, 500 * 1024).toString('utf-8') + '\n\n[Content truncated - file too large]'
        }
      } catch (error) {
        console.error('Failed to read file:', error)
      }
    }

    return {
      name: fileName,
      path: filePath,
      size,
      content
    }
  })

  ipcMain.handle('file:copyToWorkspace', async (_, sourcePath: string, workspacePath: string) => {
    const { basename } = await import('path')
    const { exec } = await import('child_process')
    const { promisify } = await import('util')
    const execAsync = promisify(exec)

    try {
      // Generate unique filename to avoid conflicts
      const fileName = basename(sourcePath)
      const timestamp = Date.now()
      const uniqueFileName = `${timestamp}-${fileName}`

      // Container path for attachments
      const containerAttachmentsPath = '/workspace/.attachments/'
      const containerFilePath = `${containerAttachmentsPath}${uniqueFileName}`

      // Create .attachments directory in container
      await execAsync(`docker exec legal-cowork-sandbox mkdir -p ${containerAttachmentsPath}`)

      // Copy file from host to container using docker cp
      await execAsync(`docker cp "${sourcePath}" legal-cowork-sandbox:${containerFilePath}`)

      console.log(`File copied to container: ${containerFilePath}`)

      // Return relative path from workspace root (for AI to use)
      return `.attachments/${uniqueFileName}`
    } catch (error) {
      console.error('Failed to copy file to container workspace:', error)
      return null
    }
  })

  ipcMain.handle('file:readContent', async (_, filePath: string) => {
    const { readFile } = await import('fs/promises')
    const { exec } = await import('child_process')
    const { promisify } = await import('util')
    const execAsync = promisify(exec)

    try {
      // Check if this is a Docker container path (/workspace/...)
      if (filePath.startsWith('/workspace/')) {
        try {
          // Try to read from Docker container
          const { stdout } = await execAsync(`docker exec legal-cowork-sandbox cat "${filePath}"`, {
            maxBuffer: 1024 * 1024, // 1MB buffer
            encoding: 'utf-8'
          })
          // Limit to 500KB for preview
          if (stdout.length > 500 * 1024) {
            return stdout.slice(0, 500 * 1024) + '\n\n[Content truncated - file too large for preview]'
          }
          return stdout
        } catch (dockerError) {
          console.error('Failed to read from Docker, trying local:', dockerError)
          // Fall through to local read
        }
      }

      // Try local filesystem read
      const content = await readFile(filePath, 'utf-8')
      // Limit to 500KB for preview
      if (content.length > 500 * 1024) {
        return content.slice(0, 500 * 1024) + '\n\n[Content truncated - file too large for preview]'
      }
      return content
    } catch (error) {
      console.error('Failed to read file:', error)
      return null
    }
  })

  // Read file specifically from Docker container
  ipcMain.handle('file:readFromDocker', async (_, containerPath: string) => {
    const { exec } = await import('child_process')
    const { promisify } = await import('util')
    const execAsync = promisify(exec)

    try {
      const { stdout } = await execAsync(`docker exec legal-cowork-sandbox cat "${containerPath}"`, {
        maxBuffer: 1024 * 1024,
        encoding: 'utf-8'
      })
      if (stdout.length > 500 * 1024) {
        return stdout.slice(0, 500 * 1024) + '\n\n[Content truncated - file too large for preview]'
      }
      return stdout
    } catch (error) {
      console.error('Failed to read from Docker:', error)
      return null
    }
  })

  ipcMain.handle('file:downloadFromDocker', async (_, containerPath: string, workspacePath: string) => {
    const { exec } = await import('child_process')
    const { promisify } = await import('util')
    const { join, basename } = await import('path')
    const { mkdir, stat } = await import('fs/promises')
    const execAsync = promisify(exec)

    try {
      // Create outfile directory in workspace
      const outfileDir = join(workspacePath, 'outfile')
      await mkdir(outfileDir, { recursive: true })

      // Get filename
      const filename = basename(containerPath)
      const localPath = join(outfileDir, filename)

      // Copy file from container to local
      await execAsync(`docker cp legal-cowork-sandbox:${containerPath} "${localPath}"`)

      // Get file size
      const stats = await stat(localPath)

      return {
        localPath,
        relativePath: `outfile/${filename}`,
        size: stats.size
      }
    } catch (error) {
      console.error('Failed to download from Docker:', error)
      return null
    }
  })

  // List files in Docker container directory
  ipcMain.handle('file:listDocker', async (_, containerPath: string) => {
    const { exec } = await import('child_process')
    const { promisify } = await import('util')
    const execAsync = promisify(exec)

    try {
      const { stdout } = await execAsync(`docker exec legal-cowork-sandbox ls -la "${containerPath}"`, {
        encoding: 'utf-8'
      })
      return stdout
    } catch (error) {
      console.error('Failed to list Docker directory:', error)
      return null
    }
  })

  ipcMain.handle('file:openInEditor', async (_, filePath: string) => {
    const { shell } = await import('electron')
    return shell.openPath(filePath)
  })

  ipcMain.handle('file:revealInFolder', async (_, filePath: string) => {
    const { shell } = await import('electron')
    shell.showItemInFolder(filePath)
  })

  // Config handlers
  ipcMain.handle('config:providers', async () => {
    if (!opencodeService) throw new Error('OpenCode service not initialized')
    return opencodeService.getProviders()
  })

  ipcMain.handle('config:isServiceReady', async () => {
    if (!opencodeService) return false
    // Actually test the connection
    try {
      const ready = await opencodeService.testConnection()
      if (ready) {
        console.log('OpenCode server is ready')
      }
      return ready
    } catch {
      return false
    }
  })

  ipcMain.handle('config:setAuth', async (_, { providerId, apiKey, baseUrl }) => {
    if (!opencodeService) throw new Error('OpenCode service not initialized')
    return opencodeService.setAuth(providerId, apiKey, baseUrl)
  })

  ipcMain.handle('config:testConnection', async () => {
    if (!opencodeService) return false
    return opencodeService.testConnection()
  })

  // API Key handlers
  ipcMain.handle('config:getApiKeys', async () => {
    return database.getApiKeys()
  })

  ipcMain.handle('config:saveApiKeys', async (_, { apiKeys, baseUrls }) => {
    return database.saveApiKeys(apiKeys, baseUrls)
  })

  // App path handler
  ipcMain.handle('app:getPath', (_, name: 'userData' | 'downloads' | 'documents') => {
    return app.getPath(name)
  })

  // ============ Configurable Agent Handlers ============

  ipcMain.handle('agent:list', async () => {
    return database.getConfigurableAgents()
  })

  ipcMain.handle('agent:get', async (_, agentId: string) => {
    return database.getConfigurableAgent(agentId)
  })

  ipcMain.handle('agent:active', async () => {
    return database.getActiveConfigurableAgents()
  })

  ipcMain.handle('agent:save', async (_, agent: any) => {
    return database.saveConfigurableAgent(agent)
  })

  ipcMain.handle('agent:delete', async (_, agentId: string) => {
    return database.deleteConfigurableAgent(agentId)
  })

  ipcMain.handle('agent:updateStatus', async (_, agentId: string, status: 'active' | 'inactive') => {
    return database.updateConfigurableAgentStatus(agentId, status)
  })

  // ============ Permission Handlers ============

  // Grant folder access permission
  ipcMain.handle('permission:grant', async (_, path: string, level: AccessLevel, sessionId?: string) => {
    const manager = getPermissionManager()
    const permission = manager.grantAccess(path, level, sessionId)

    // Notify renderer about the permission change
    mainWindow?.webContents.send('permission:changed', {
      type: 'granted',
      permission
    })

    return permission
  })

  // Revoke folder access permission
  ipcMain.handle('permission:revoke', async (_, path: string) => {
    const manager = getPermissionManager()
    manager.revokeAccess(path)

    // Notify renderer about the permission change
    mainWindow?.webContents.send('permission:changed', {
      type: 'revoked',
      path
    })
  })

  // Update permission access level
  ipcMain.handle('permission:update', async (_, path: string, newLevel: AccessLevel) => {
    const manager = getPermissionManager()
    const permission = manager.updateAccessLevel(path, newLevel)

    if (permission) {
      mainWindow?.webContents.send('permission:changed', {
        type: 'updated',
        permission
      })
    }

    return permission
  })

  // Get all permissions
  ipcMain.handle('permission:list', async () => {
    const manager = getPermissionManager()
    return manager.getPermissions()
  })

  // Check if operation is allowed on path
  ipcMain.handle('permission:check', async (_, path: string, operation: FileOperation) => {
    const manager = getPermissionManager()
    return manager.checkAccess(path, operation)
  })

  // Validate if path is within any authorized folder
  ipcMain.handle('permission:validate', async (_, path: string) => {
    const manager = getPermissionManager()
    return manager.validatePath(path)
  })

  // Create a permission request (for AI to request access)
  ipcMain.handle('permission:request', async (_, path: string, level: AccessLevel, reason?: string) => {
    const manager = getPermissionManager()
    const request = manager.createRequest(path, level, reason)

    // Notify renderer to show permission dialog
    mainWindow?.webContents.send('permission:request', request)

    return request
  })

  // Resolve a pending permission request
  ipcMain.handle('permission:resolve', async (_, requestId: string, granted: boolean, grantedLevel?: AccessLevel) => {
    const manager = getPermissionManager()
    return manager.resolveRequest(requestId, granted, grantedLevel)
  })

  // Get pending permission requests
  ipcMain.handle('permission:pending', async () => {
    const manager = getPermissionManager()
    return manager.getPendingRequests()
  })

  // Clear all permissions
  ipcMain.handle('permission:clear', async () => {
    const manager = getPermissionManager()
    manager.clearAll()

    mainWindow?.webContents.send('permission:changed', {
      type: 'cleared'
    })
  })

  // Get mountable folders for Docker
  ipcMain.handle('permission:getMountable', async () => {
    const manager = getPermissionManager()
    return manager.getMountableFolders()
  })

  // Select folder with permission dialog
  ipcMain.handle('permission:selectFolder', async (_, defaultLevel: string = 'read-write') => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openDirectory'],
      title: 'Select Folder to Grant Access'
    })

    if (result.canceled || !result.filePaths[0]) {
      return null
    }

    const folderPath = result.filePaths[0]

    // Return the selected path - the renderer will handle the permission dialog
    return {
      path: folderPath,
      suggestedLevel: defaultLevel
    }
  })

  // Apply folder permissions to Docker container (restart if needed)
  ipcMain.handle('permission:applyToDocker', async () => {
    const manager = getPermissionManager()
    const mountableFolders = manager.getMountableFolders()

    // Convert to FolderMount format
    const folderMounts = mountableFolders.map(f => ({
      path: f.path,
      accessLevel: f.accessLevel
    }))

    // Check if Docker is running
    const status = await dockerController.getStatus()
    if (status !== 'running') {
      console.log('[Permission] Docker not running, mounts will be applied on next start')
      return { applied: false, reason: 'Docker not running' }
    }

    // Restart container with new mounts
    try {
      const newPort = await dockerController.restartWithNewMounts(folderMounts)
      if (newPort) {
        // Reinitialize services with new port
        const serverUrl = `http://localhost:${newPort}`
        opencodeService = new OpenCodeService(serverUrl)
        eventStreamService = new EventStreamService(serverUrl)

        // Restart event stream
        if (mainWindow) {
          eventStreamService.subscribe((event) => {
            mainWindow?.webContents.send('session:event', event)
          }).catch(err => {
            console.error('Event stream subscription failed:', err)
          })
        }

        return { applied: true, newPort }
      }
      return { applied: false, reason: 'No changes needed' }
    } catch (error) {
      console.error('[Permission] Failed to apply mounts:', error)
      return { applied: false, reason: String(error) }
    }
  })

}

// App lifecycle
app.whenReady().then(async () => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.legalcowork.app')

  // Default open or close DevTools by F12 in development
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  await initializeServices()
  setupIpcHandlers()
  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', async () => {
  await dockerController.stopContainer()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', async () => {
  await dockerController.stopContainer()
})
