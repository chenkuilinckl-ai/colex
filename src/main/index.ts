import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { DockerController } from './services/dockerController'
import { DatabaseService } from './services/database'
import { OpenCodeService } from './services/opencodeClient'
import { EventStreamService } from './services/eventStream'

let mainWindow: BrowserWindow | null = null
const dockerController = new DockerController()
const database = new DatabaseService()
let opencodeService: OpenCodeService | null = null
let eventStreamService: EventStreamService | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    show: false,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 15, y: 15 },
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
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

  // Check Docker availability
  const dockerAvailable = await dockerController.checkDocker()
  if (!dockerAvailable) {
    dialog.showErrorBox(
      'Docker Not Found',
      'Legal Cowork requires Docker to run. Please install Docker Desktop and try again.'
    )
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
      const port = await dockerController.startContainer(projectPath)
      const serverUrl = `http://localhost:${port}`

      // Initialize OpenCode service
      opencodeService = new OpenCodeService(serverUrl)
      eventStreamService = new EventStreamService(serverUrl)

      // Start event stream
      if (mainWindow) {
        eventStreamService.subscribe((event) => {
          mainWindow?.webContents.send('session:event', event)
        })
      }

      return { success: true, serverUrl }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  })

  ipcMain.handle('docker:stop', async () => {
    await dockerController.stopContainer()
    opencodeService = null
    eventStreamService?.unsubscribe()
    eventStreamService = null
  })

  ipcMain.handle('docker:status', async () => {
    return dockerController.getStatus()
  })

  // Session handlers
  ipcMain.handle('session:create', async (_, title?: string) => {
    if (!opencodeService) throw new Error('OpenCode service not initialized')
    const session = await opencodeService.createSession(title)
    await database.saveSession(session)
    return session
  })

  ipcMain.handle('session:list', async () => {
    return database.getSessions()
  })

  ipcMain.handle('session:chat', async (_, { sessionId, message, modelId, providerId }) => {
    if (!opencodeService) throw new Error('OpenCode service not initialized')
    return opencodeService.sendMessage(sessionId, message, modelId, providerId)
  })

  ipcMain.handle('session:abort', async (_, sessionId: string) => {
    if (!opencodeService) throw new Error('OpenCode service not initialized')
    return opencodeService.abortSession(sessionId)
  })

  // Skill handlers
  ipcMain.handle('skill:list', async () => {
    return database.getSkills()
  })

  ipcMain.handle('skill:save', async (_, skill) => {
    return database.saveSkill(skill)
  })

  ipcMain.handle('skill:delete', async (_, skillId: string) => {
    return database.deleteSkill(skillId)
  })

  // File handlers
  ipcMain.handle('file:selectFolder', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openDirectory']
    })
    return result.filePaths[0] || null
  })

  // Config handlers
  ipcMain.handle('config:providers', async () => {
    if (!opencodeService) throw new Error('OpenCode service not initialized')
    return opencodeService.getProviders()
  })

  // App path handler
  ipcMain.handle('app:getPath', (_, name: 'userData' | 'downloads' | 'documents') => {
    return app.getPath(name)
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
