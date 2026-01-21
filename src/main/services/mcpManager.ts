/**
 * MCP 服务器管理器
 * 负责 MCP 服务器的启动、停止、注册和健康检查
 */

import { spawn, ChildProcess } from 'child_process'
import { EventEmitter } from 'events'
import * as net from 'net'
import * as os from 'os'
import * as fs from 'fs/promises'
import * as path from 'path'
import type {
  MCPServerConfig,
  MCPServerRuntime,
  MCPServer,
  MCPPresetType,
  MCP_PRESETS,
  MCP_BASE_PORT,
} from '../../shared/types/mcp'

// 重新导入常量（避免循环依赖）
const PRESETS = {
  playwright: {
    type: 'playwright' as const,
    name: 'Playwright',
    command: ['npx', '-y', '@playwright/mcp@latest'],
    defaultArgs: ['--host', '0.0.0.0', '--allowed-hosts', '*'],
    portOffset: 0,
    sseEndpoint: '/sse',
  },
  puppeteer: {
    type: 'puppeteer' as const,
    name: 'Puppeteer',
    command: ['npx', '-y', '@anthropic-ai/mcp-server-puppeteer'],
    defaultArgs: ['--host', '0.0.0.0'],
    portOffset: 1,
    sseEndpoint: '/sse',
  },
  filesystem: {
    type: 'filesystem' as const,
    name: 'Filesystem',
    command: ['npx', '-y', '@anthropic-ai/mcp-server-filesystem'],
    defaultArgs: [],
    portOffset: 2,
    sseEndpoint: '/sse',
  },
  custom: {
    type: 'custom' as const,
    name: 'Custom',
    command: [],
    defaultArgs: [],
    portOffset: 10,
    sseEndpoint: '/sse',
  },
}

const BASE_PORT = 3100

interface MCPProcess {
  process: ChildProcess
  config: MCPServerConfig
  runtime: MCPServerRuntime
  intentionallyStopped: boolean  // 标记是否是用户主动停止
  restartAttempts: number        // 重启尝试次数
  lastRestartTime: number        // 上次重启时间
}

interface DatabaseService {
  getMCPServers(): Promise<MCPServerConfig[]>
  getMCPServer(id: string): Promise<MCPServerConfig | null>
  saveMCPServer(config: MCPServerConfig): Promise<void>
  deleteMCPServer(id: string): Promise<void>
  getMCPServerByPort(port: number): Promise<MCPServerConfig | null>
}

interface DockerService {
  exec(command: string[]): Promise<string>
}

export class MCPManager extends EventEmitter {
  private processes: Map<string, MCPProcess> = new Map()
  private openCodePort: number | null = null
  private hostIP: string = ''
  private database: DatabaseService
  private docker: DockerService | null = null
  private reconnectInterval: NodeJS.Timeout | null = null
  private initialized: boolean = false
  private startingServers: Set<string> = new Set()  // 防止并发启动同一服务器
  private projectPath: string = ''  // 项目路径，用于访问配置文件

  constructor(database: DatabaseService, docker?: DockerService) {
    super()
    this.database = database
    this.docker = docker || null
  }

  // ========== 生命周期 ==========

  /**
   * 初始化管理器
   */
  async initialize(): Promise<void> {
    if (this.initialized) return

    console.log('[MCPManager] 初始化...')

    // 获取宿主机 IP
    this.hostIP = await this.getHostIP()
    console.log(`[MCPManager] 宿主机 IP: ${this.hostIP}`)

    this.initialized = true
    console.log('[MCPManager] 初始化完成')
  }

  /**
   * Docker 启动后调用
   */
  async onDockerStarted(openCodePort: number, projectPath: string): Promise<void> {
    console.log(`[MCPManager] Docker 已启动，OpenCode 端口: ${openCodePort}`)

    this.openCodePort = openCodePort
    this.projectPath = projectPath

    // 刷新宿主机 IP
    this.hostIP = await this.getHostIP()

    // 启动自动重连检查
    this.startAutoReconnect()

    // 启动所有 autoStart 的 MCP 服务器
    const configs = await this.database.getMCPServers()

    for (const config of configs) {
      if (!config.enabled || !config.autoStart) continue

      try {
        const runtime = this.processes.get(config.id)?.runtime

        if (runtime?.status === 'running') {
          // 只需要重新注册到 OpenCode
          console.log(`[MCPManager] ${config.name} 已在运行，重新注册到 OpenCode`)
          await this.registerToOpenCode(config)
        } else {
          // 启动服务器并注册
          console.log(`[MCPManager] 启动 ${config.name}...`)
          await this.startServer(config.id)
        }
      } catch (error) {
        console.error(`[MCPManager] 启动 ${config.name} 失败:`, error)
        // 继续启动其他 MCP
      }
    }
  }

  /**
   * Docker 停止前调用
   */
  async onDockerStopping(): Promise<void> {
    console.log('[MCPManager] Docker 正在停止，清理 MCP 连接...')

    this.openCodePort = null

    // 停止自动重连
    if (this.reconnectInterval) {
      clearInterval(this.reconnectInterval)
      this.reconnectInterval = null
    }

    // 更新所有服务器状态（断开与 OpenCode 的连接）
    for (const [id, proc] of this.processes) {
      proc.runtime.connectedToOpenCode = false
      this.emit('status-changed', id, proc.runtime)
    }
  }

  /**
   * 关闭管理器（应用退出时调用）
   */
  async shutdown(): Promise<void> {
    console.log('[MCPManager] 关闭管理器...')

    // 停止自动重连
    if (this.reconnectInterval) {
      clearInterval(this.reconnectInterval)
      this.reconnectInterval = null
    }

    // 标记所有服务器为主动停止，防止触发重启
    for (const [, proc] of this.processes) {
      proc.intentionallyStopped = true
    }

    // 停止所有 MCP 服务器
    const ids = Array.from(this.processes.keys())
    for (const id of ids) {
      try {
        await this.stopServer(id)
      } catch (error) {
        console.error(`[MCPManager] 停止 ${id} 失败:`, error)
      }
    }

    console.log('[MCPManager] 管理器已关闭')
  }

  // ========== MCP 管理 ==========

  /**
   * 添加 MCP 服务器配置
   */
  async addServer(config: Partial<MCPServerConfig>): Promise<MCPServerConfig> {
    const id = config.id || crypto.randomUUID()
    const type = config.type || 'custom'
    const preset = PRESETS[type]
    const now = new Date().toISOString()

    // 分配端口
    const port = config.assignedPort || await this.allocatePort(type)

    const fullConfig: MCPServerConfig = {
      id,
      name: config.name || preset?.name || 'Custom MCP',
      type,
      runMode: config.runMode || 'local',
      command: config.command || preset?.command || [],
      args: config.args || preset?.defaultArgs || [],
      environment: config.environment || {},
      remoteUrl: config.remoteUrl,
      remoteHeaders: config.remoteHeaders,
      assignedPort: port,
      enabled: config.enabled ?? true,
      autoStart: config.autoStart ?? true,
      createdAt: config.createdAt || now,
      updatedAt: now,
    }

    // 保存到数据库
    await this.database.saveMCPServer(fullConfig)

    console.log(`[MCPManager] 添加 MCP 服务器: ${fullConfig.name} (端口: ${port})`)

    return fullConfig
  }

  /**
   * 更新 MCP 服务器配置
   */
  async updateServer(id: string, updates: Partial<MCPServerConfig>): Promise<void> {
    const config = await this.database.getMCPServer(id)
    if (!config) {
      throw new Error(`MCP 服务器不存在: ${id}`)
    }

    const updatedConfig: MCPServerConfig = {
      ...config,
      ...updates,
      updatedAt: new Date().toISOString(),
    }

    await this.database.saveMCPServer(updatedConfig)

    // 如果正在运行且配置有变化，重启服务器
    const proc = this.processes.get(id)
    if (proc && proc.runtime.status === 'running') {
      if (updates.command || updates.args || updates.environment || updates.assignedPort) {
        console.log(`[MCPManager] ${config.name} 配置已更改，重启服务器...`)
        await this.stopServer(id)
        await this.startServer(id)
      }
    }
  }

  /**
   * 删除 MCP 服务器
   */
  async removeServer(id: string): Promise<void> {
    // 先停止服务器
    if (this.processes.has(id)) {
      await this.stopServer(id)
    }

    // 从 OpenCode 注销
    const config = await this.database.getMCPServer(id)
    if (config && this.openCodePort) {
      await this.unregisterFromOpenCode(config.name)
    }

    // 从数据库删除
    await this.database.deleteMCPServer(id)

    console.log(`[MCPManager] 删除 MCP 服务器: ${id}`)
  }

  /**
   * 启动单个 MCP 服务器
   */
  async startServer(id: string): Promise<void> {
    const config = await this.database.getMCPServer(id)
    if (!config) {
      throw new Error(`MCP 服务器不存在: ${id}`)
    }

    // 检查是否正在启动中（防止并发启动）
    if (this.startingServers.has(id)) {
      console.log(`[MCPManager] ${config.name} 正在启动中，跳过重复启动`)
      return
    }

    const existingProc = this.processes.get(id)
    if (existingProc) {
      const status = existingProc.runtime.status
      if (status === 'starting' || status === 'running' || status === 'connected') {
        console.log(`[MCPManager] ${config.name} 已在运行中 (状态: ${status})`)
        return
      }

      // 如果是错误状态，先清理旧进程
      if (status === 'error' && existingProc.process?.pid) {
        console.log(`[MCPManager] ${config.name} 处于错误状态，先清理旧进程...`)
        existingProc.intentionallyStopped = true  // 防止退出事件触发重启
        try {
          process.kill(existingProc.process.pid, 'SIGKILL')
        } catch {}
        await this.sleep(1000)
      }

      // 删除旧记录
      this.processes.delete(id)
    }

    // 标记为正在启动
    this.startingServers.add(id)
    console.log(`[MCPManager] 开始启动 ${config.name}...`)

    // 初始化运行时状态
    const runtime: MCPServerRuntime = {
      id,
      status: 'starting',
      port: config.assignedPort,
      connectedToOpenCode: false,
    }

    this.emit('status-changed', id, runtime)

    try {
      // 远程模式不需要启动本地进程
      if (config.runMode === 'remote') {
        runtime.status = 'running'
        runtime.startedAt = new Date().toISOString()

        this.processes.set(id, {
          process: null as any,
          config,
          runtime,
          intentionallyStopped: false,
          restartAttempts: 0,
          lastRestartTime: 0,
        })

        this.emit('status-changed', id, runtime)

        // 注册到 OpenCode
        if (this.openCodePort) {
          await this.registerToOpenCode(config)
        }

        // 远程模式启动成功，移除启动锁
        this.startingServers.delete(id)
        return
      }

      // 本地模式：检查端口是否被占用
      if (config.assignedPort && await this.isPortInUse(config.assignedPort)) {
        console.log(`[MCPManager] 端口 ${config.assignedPort} 被占用，尝试释放...`)
        await this.killProcessOnPort(config.assignedPort)
        await this.sleep(1000)

        if (await this.isPortInUse(config.assignedPort)) {
          throw new Error(`端口 ${config.assignedPort} 被占用且无法释放`)
        }
      }

      // 构建命令参数
      const args = [
        ...(config.command?.slice(1) || []),
        ...(config.args || []),
        '--port', String(config.assignedPort),
      ]

      // 获取完整的命令路径
      const command = config.command?.[0] || 'npx'

      console.log(`[MCPManager] 启动命令: ${command} ${args.join(' ')}`)

      // 启动进程
      const proc = spawn(command, args, {
        env: {
          ...process.env,
          ...config.environment,
          // 确保 PATH 包含常用的 node 安装位置
          PATH: `${process.env.PATH}:/usr/local/bin:/opt/homebrew/bin`,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: false,
      })

      // 监控进程输出
      proc.stdout?.on('data', (data) => {
        console.log(`[MCP:${config.name}] ${data.toString().trim()}`)
      })

      proc.stderr?.on('data', (data) => {
        console.error(`[MCP:${config.name}] ${data.toString().trim()}`)
      })

      // 监控进程退出
      this.monitorProcess(id, proc, config)

      runtime.pid = proc.pid
      runtime.startedAt = new Date().toISOString()

      this.processes.set(id, {
        process: proc,
        config,
        runtime,
        intentionallyStopped: false,
        restartAttempts: 0,
        lastRestartTime: Date.now(),
      })

      // 等待启动完成
      const started = await this.waitForHealthy(id, config.assignedPort!, {
        timeout: 30000,
        interval: 1000,
        retries: 3,
      })

      if (!started) {
        throw new Error('MCP 服务器启动超时')
      }

      runtime.status = 'running'
      this.emit('status-changed', id, runtime)

      console.log(`[MCPManager] ${config.name} 启动成功 (PID: ${proc.pid}, 端口: ${config.assignedPort})`)

      // 等待服务器完全稳定后再注册
      await this.sleep(2000)

      // 检查进程是否还在运行
      const currentProc = this.processes.get(id)
      if (!currentProc || currentProc.intentionallyStopped) {
        console.log(`[MCPManager] ${config.name} 已停止，跳过注册`)
        this.startingServers.delete(id)
        return
      }

      // 注册到 OpenCode
      if (this.openCodePort) {
        // 再次检查进程是否还在运行
        if (proc.pid && this.isProcessRunning(proc.pid)) {
          await this.registerToOpenCode(config)
        } else {
          console.log(`[MCPManager] ${config.name} 进程已退出，跳过注册`)
        }
      }

      // 启动成功，移除启动锁
      this.startingServers.delete(id)

    } catch (error: any) {
      // 移除启动锁
      this.startingServers.delete(id)

      runtime.status = 'error'
      runtime.lastError = error.message

      this.emit('status-changed', id, runtime)

      // 清理
      await this.cleanupServer(id)

      throw error
    }
  }

  /**
   * 停止单个 MCP 服务器
   */
  async stopServer(id: string): Promise<void> {
    const proc = this.processes.get(id)
    if (!proc) {
      console.log(`[MCPManager] ${id} 未在运行`)
      return
    }

    console.log(`[MCPManager] 停止 ${proc.config.name}...`)

    // 标记为用户主动停止，防止 exit 事件触发重启
    proc.intentionallyStopped = true

    // 从 OpenCode 注销
    if (this.openCodePort) {
      await this.unregisterFromOpenCode(proc.config.name)
    }

    // 终止进程
    if (proc.process && proc.process.pid) {
      try {
        process.kill(proc.process.pid, 'SIGTERM')

        // 等待进程退出
        await new Promise<void>((resolve) => {
          const timeout = setTimeout(() => {
            // 强制终止
            try {
              process.kill(proc.process.pid!, 'SIGKILL')
            } catch {}
            resolve()
          }, 5000)

          proc.process.once('exit', () => {
            clearTimeout(timeout)
            resolve()
          })
        })
      } catch (error) {
        console.error(`[MCPManager] 终止进程失败:`, error)
      }
    }

    // 更新状态
    proc.runtime.status = 'stopped'
    proc.runtime.pid = undefined
    proc.runtime.connectedToOpenCode = false

    this.emit('status-changed', id, proc.runtime)
    this.processes.delete(id)

    console.log(`[MCPManager] ${proc.config.name} 已停止`)
  }

  /**
   * 获取所有服务器状态
   */
  async getServersStatus(): Promise<MCPServer[]> {
    const configs = await this.database.getMCPServers()

    return configs.map((config) => {
      const proc = this.processes.get(config.id)
      const runtime: MCPServerRuntime = proc?.runtime || {
        id: config.id,
        status: 'stopped',
        port: config.assignedPort,
        connectedToOpenCode: false,
      }

      return { ...config, runtime }
    })
  }

  /**
   * 获取单个服务器状态
   */
  async getServerStatus(id: string): Promise<MCPServer | null> {
    const config = await this.database.getMCPServer(id)
    if (!config) return null

    const proc = this.processes.get(id)
    const runtime: MCPServerRuntime = proc?.runtime || {
      id,
      status: 'stopped',
      port: config.assignedPort,
      connectedToOpenCode: false,
    }

    return { ...config, runtime }
  }

  /**
   * 获取所有服务器配置（带运行时状态）
   */
  async getServers(): Promise<MCPServer[]> {
    return this.getServersStatus()
  }

  /**
   * 获取单个服务器的运行时状态
   */
  getRuntimeStatus(id: string): MCPServerRuntime | null {
    const proc = this.processes.get(id)
    return proc?.runtime || null
  }

  /**
   * 获取所有服务器的运行时状态
   */
  getAllRuntimeStatus(): Record<string, MCPServerRuntime> {
    const result: Record<string, MCPServerRuntime> = {}

    for (const [id, proc] of this.processes) {
      result[id] = proc.runtime
    }

    return result
  }

  // ========== 内部方法 ==========

  /**
   * 分配端口
   */
  private async allocatePort(type: MCPPresetType): Promise<number> {
    const preset = PRESETS[type]
    const preferredPort = BASE_PORT + (preset?.portOffset || 0)

    // 检查首选端口
    if (!await this.isPortInUse(preferredPort)) {
      const existing = await this.database.getMCPServerByPort(preferredPort)
      if (!existing) {
        return preferredPort
      }
    }

    // 首选端口被占用，寻找可用端口
    for (let port = BASE_PORT; port < BASE_PORT + 100; port++) {
      if (await this.isPortInUse(port)) continue

      const existing = await this.database.getMCPServerByPort(port)
      if (!existing) {
        return port
      }
    }

    throw new Error('无法分配 MCP 端口：所有端口都被占用')
  }

  /**
   * 检查端口是否被占用
   */
  private isPortInUse(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      const server = net.createServer()
      server.once('error', () => resolve(true))
      server.once('listening', () => {
        server.close()
        resolve(false)
      })
      server.listen(port, '127.0.0.1')
    })
  }

  /**
   * 终止占用端口的进程
   */
  private async killProcessOnPort(port: number): Promise<void> {
    return new Promise((resolve) => {
      const { exec } = require('child_process')
      exec(`lsof -ti:${port} | xargs kill -9 2>/dev/null`, () => {
        resolve()
      })
    })
  }

  /**
   * 等待服务器健康
   */
  private async waitForHealthy(
    id: string,
    port: number,
    options: { timeout: number; interval: number; retries: number }
  ): Promise<boolean> {
    const startTime = Date.now()

    while (Date.now() - startTime < options.timeout) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/`, {
          method: 'GET',
          signal: AbortSignal.timeout(2000),
        })

        // 任何响应都表示服务器已启动
        return true
      } catch {
        // 继续等待
      }

      await this.sleep(options.interval)
    }

    return false
  }

  /**
   * 向 OpenCode 注册 MCP (通过配置文件)
   */
  private async registerToOpenCode(config: MCPServerConfig): Promise<boolean> {
    if (!this.openCodePort) {
      console.warn(`[MCPManager] OpenCode 未连接，无法注册 ${config.name}`)
      return false
    }

    try {
      // 读取当前的 opencode.json
      const configContent = await this.readOpencodeConfig()

      // 准备 MCP 配置
      const mcpName = config.name.toLowerCase().replace(/\s+/g, '-')
      const preset = PRESETS[config.type]

      let mcpConfig: any

      if (config.runMode === 'remote') {
        // 远程模式
        console.log(`[MCPManager] 配置远程MCP: ${config.name}`)
        console.log(`[MCPManager] Remote URL: ${config.remoteUrl}`)
        console.log(`[MCPManager] Remote Headers:`, config.remoteHeaders)

        mcpConfig = {
          type: 'remote',
          url: config.remoteUrl,
          enabled: config.enabled,
        }

        if (config.remoteHeaders && Object.keys(config.remoteHeaders).length > 0) {
          mcpConfig.headers = config.remoteHeaders
        }
      } else {
        // 本地模式
        const sseEndpoint = preset?.sseEndpoint || '/sse'
        const url = `http://${this.hostIP}:${config.assignedPort}${sseEndpoint}`

        mcpConfig = {
          type: 'remote',  // 使用 remote 类型连接到本地MCP服务器
          url,
          enabled: config.enabled,
        }
      }

      // 更新 mcp 配置
      if (!configContent.mcp) {
        configContent.mcp = {}
      }
      configContent.mcp[mcpName] = mcpConfig

      // 写入配置文件
      await this.writeOpencodeConfig(configContent)

      console.log(`[MCPManager] ${config.name} 配置已写入 opencode.json`)
      console.log(`[MCPManager] MCP配置内容:`, JSON.stringify(mcpConfig, null, 2))

      // 尝试通知 OpenCode 重新加载配置
      await this.reloadOpencodeConfig()

      // 等待配置加载
      await this.sleep(3000)

      // 检查连接状态
      const connected = await this.checkMCPConnection(mcpName)

      const proc = this.processes.get(config.id)
      if (proc) {
        proc.runtime.connectedToOpenCode = connected
        proc.runtime.status = connected ? 'connected' : 'running'
        this.emit('status-changed', config.id, proc.runtime)
      }

      return connected

    } catch (error: any) {
      console.error(`[MCPManager] 注册 ${config.name} 失败:`, error.message)

      const proc = this.processes.get(config.id)
      if (proc) {
        proc.runtime.connectedToOpenCode = false
        proc.runtime.lastError = error.message
        this.emit('status-changed', config.id, proc.runtime)
      }

      return false
    }
  }

  /**
   * 读取 opencode.json 配置（直接从项目目录读取）
   */
  private async readOpencodeConfig(): Promise<any> {
    try {
      const configPath = path.join(this.projectPath, '.opencode', 'opencode.json')
      const content = await fs.readFile(configPath, 'utf-8')
      return JSON.parse(content)
    } catch (error) {
      // 如果文件不存在，返回默认配置
      console.warn(`[MCPManager] 读取配置失败，使用默认配置:`, error)
      return {
        "$schema": "https://opencode.ai/config.json",
        "default_agent": "build",
        "permission": {
          "write": "allow",
          "edit": "allow",
          "bash": "allow"
        },
        "tools": {
          "todowrite": true,
          "todoread": true,
          "question": true
        }
      }
    }
  }

  /**
   * 写入 opencode.json 配置（直接写入项目目录）
   */
  private async writeOpencodeConfig(config: any): Promise<void> {
    try {
      const configDir = path.join(this.projectPath, '.opencode')
      const configPath = path.join(configDir, 'opencode.json')

      // 确保目录存在
      await fs.mkdir(configDir, { recursive: true })

      // 写入配置文件
      const content = JSON.stringify(config, null, 2)
      await fs.writeFile(configPath, content, 'utf-8')

      console.log(`[MCPManager] 配置已写入: ${configPath}`)
    } catch (error) {
      console.error(`[MCPManager] 写入配置失败:`, error)
      throw error
    }
  }

  /**
   * 重新加载 OpenCode 配置
   * 通过重启 OpenCode 进程来实现
   */
  private async reloadOpencodeConfig(): Promise<void> {
    if (!this.docker) {
      console.warn(`[MCPManager] Docker服务未配置，无法重载OpenCode配置`)
      return
    }

    try {
      console.log(`[MCPManager] 尝试重新加载OpenCode配置...`)

      // 查找 OpenCode 进程 PID
      const findPidOutput = await this.docker.exec([
        'sh', '-c', 'pgrep -f "opencode serve"'
      ])

      const pid = findPidOutput.trim()

      if (pid) {
        console.log(`[MCPManager] 找到OpenCode进程 PID: ${pid}`)

        // 先尝试发送 SIGHUP 信号来触发配置重载
        try {
          await this.docker.exec(['kill', '-HUP', pid])
          console.log(`[MCPManager] 已发送SIGHUP信号到OpenCode进程`)
        } catch (error) {
          console.log(`[MCPManager] SIGHUP失败，尝试重启OpenCode进程...`)

          // SIGHUP不起作用，重启进程
          await this.docker.exec(['kill', pid])
          await this.sleep(1000)

          // 重新启动 OpenCode
          await this.docker.exec([
            'sh', '-c',
            'cd /workspace && nohup opencode serve --port 4096 --hostname 0.0.0.0 > /tmp/opencode.log 2>&1 &'
          ])

          console.log(`[MCPManager] OpenCode进程已重启`)

          // 等待服务器启动
          await this.sleep(5000)
        }
      } else {
        console.warn(`[MCPManager] 未找到OpenCode进程，可能已停止`)
      }
    } catch (error) {
      console.error(`[MCPManager] 重载OpenCode配置失败:`, error)
      // 不抛出错误，继续执行
    }
  }

  /**
   * 检查 MCP 连接状态
   */
  private async checkMCPConnection(mcpName: string): Promise<boolean> {
    try {
      // 注意：OpenCode 可能需要重启才能加载新的 MCP 配置
      // 这里我们简单地等待一段时间后检查
      const response = await fetch(`http://localhost:${this.openCodePort}/mcp/status`, {
        signal: AbortSignal.timeout(5000),
      })

      if (!response.ok) {
        return false
      }

      const status = await response.json()
      return status[mcpName]?.status === 'connected'
    } catch {
      return false
    }
  }

  /**
   * 从 OpenCode 注销 MCP (从配置文件删除)
   */
  private async unregisterFromOpenCode(name: string): Promise<void> {
    if (!this.openCodePort) return

    try {
      const mcpName = name.toLowerCase().replace(/\s+/g, '-')

      // 读取配置
      const configContent = await this.readOpencodeConfig()

      // 删除 MCP 配置
      if (configContent.mcp && configContent.mcp[mcpName]) {
        delete configContent.mcp[mcpName]

        // 写回配置
        await this.writeOpencodeConfig(configContent)

        console.log(`[MCPManager] ${name} 已从 opencode.json 移除`)
      }
    } catch (error) {
      console.warn(`[MCPManager] 注销 ${name} 失败:`, error)
    }
  }

  /**
   * 监控进程
   */
  private monitorProcess(id: string, proc: ChildProcess, config: MCPServerConfig): void {
    const MAX_RESTART_ATTEMPTS = 3
    const RESTART_COOLDOWN_MS = 10000  // 10秒冷却时间

    proc.on('exit', async (code, signal) => {
      console.log(`[MCPManager] ${config.name} 退出: code=${code}, signal=${signal}`)

      const mcpProc = this.processes.get(id)
      if (!mcpProc) return

      // 如果是用户主动停止，不触发重启
      if (mcpProc.intentionallyStopped) {
        console.log(`[MCPManager] ${config.name} 是用户主动停止的，不重启`)
        mcpProc.runtime.status = 'stopped'
        mcpProc.runtime.connectedToOpenCode = false
        this.emit('status-changed', id, mcpProc.runtime)
        return
      }

      // 如果退出码为 0，表示正常退出，不需要重启
      if (code === 0) {
        console.log(`[MCPManager] ${config.name} 正常退出 (code=0)`)
        mcpProc.runtime.status = 'stopped'
        mcpProc.runtime.connectedToOpenCode = false
        this.emit('status-changed', id, mcpProc.runtime)
        return
      }

      // 检查重启次数限制
      if (mcpProc.restartAttempts >= MAX_RESTART_ATTEMPTS) {
        console.error(`[MCPManager] ${config.name} 重启次数已达上限 (${MAX_RESTART_ATTEMPTS})，停止重启`)
        mcpProc.runtime.status = 'error'
        mcpProc.runtime.lastError = `重启失败次数过多 (${MAX_RESTART_ATTEMPTS} 次)`
        this.emit('status-changed', id, mcpProc.runtime)
        return
      }

      // 检查冷却时间
      const now = Date.now()
      const timeSinceLastRestart = now - mcpProc.lastRestartTime
      if (timeSinceLastRestart < RESTART_COOLDOWN_MS) {
        console.log(`[MCPManager] ${config.name} 重启冷却中，等待 ${RESTART_COOLDOWN_MS - timeSinceLastRestart}ms`)
      }

      // 检查配置是否需要自动重启
      const latestConfig = await this.database.getMCPServer(id)
      if (!latestConfig?.enabled || !latestConfig?.autoStart) {
        console.log(`[MCPManager] ${config.name} 未启用自动重启`)
        mcpProc.runtime.status = 'stopped'
        mcpProc.runtime.connectedToOpenCode = false
        this.emit('status-changed', id, mcpProc.runtime)
        return
      }

      mcpProc.runtime.status = 'error'
      mcpProc.runtime.lastError = `进程退出 (code: ${code})`
      this.emit('status-changed', id, mcpProc.runtime)

      // 计算重启延迟（指数退避）
      const delay = Math.max(RESTART_COOLDOWN_MS - timeSinceLastRestart, 0) +
                    (mcpProc.restartAttempts * 2000)  // 每次失败增加 2 秒

      console.log(`[MCPManager] ${config.name} 将在 ${delay}ms 后重启 (第 ${mcpProc.restartAttempts + 1} 次尝试)`)

      // 延迟重启
      setTimeout(async () => {
        try {
          // 再次检查是否被用户停止
          const currentProc = this.processes.get(id)
          if (!currentProc || currentProc.intentionallyStopped) {
            console.log(`[MCPManager] ${config.name} 已被停止，取消重启`)
            return
          }

          // 更新重启计数器
          currentProc.restartAttempts++
          currentProc.lastRestartTime = Date.now()

          // 清理当前进程记录，让 startServer 可以重新启动
          this.processes.delete(id)

          console.log(`[MCPManager] 尝试重启 ${config.name}...`)
          await this.startServer(id)

          // 重启成功后重置计数器
          const newProc = this.processes.get(id)
          if (newProc) {
            newProc.restartAttempts = 0
          }
        } catch (error) {
          console.error(`[MCPManager] 重启 ${config.name} 失败:`, error)
        }
      }, delay)
    })

    proc.on('error', (error) => {
      console.error(`[MCPManager] ${config.name} 进程错误:`, error)

      const mcpProc = this.processes.get(id)
      if (mcpProc) {
        mcpProc.runtime.status = 'error'
        mcpProc.runtime.lastError = error.message
        this.emit('status-changed', id, mcpProc.runtime)
      }
    })
  }

  /**
   * 清理服务器
   */
  private async cleanupServer(id: string): Promise<void> {
    const proc = this.processes.get(id)
    if (proc?.process?.pid) {
      try {
        process.kill(proc.process.pid, 'SIGKILL')
      } catch {}
    }
    this.processes.delete(id)
  }

  /**
   * 自动重连检查
   */
  private startAutoReconnect(): void {
    if (this.reconnectInterval) {
      clearInterval(this.reconnectInterval)
    }

    this.reconnectInterval = setInterval(async () => {
      if (!this.openCodePort) return

      for (const [id, proc] of this.processes) {
        // 跳过未运行或已连接的服务器
        if (proc.runtime.status !== 'running' || proc.runtime.connectedToOpenCode) {
          continue
        }

        const config = await this.database.getMCPServer(id)
        if (!config?.enabled) continue

        console.log(`[MCPManager] 尝试重新连接 ${config.name} 到 OpenCode...`)
        await this.registerToOpenCode(config)
      }
    }, 30000) // 每 30 秒检查一次
  }

  /**
   * 获取宿主机 IP
   */
  private async getHostIP(): Promise<string> {
    const interfaces = os.networkInterfaces()

    for (const name of Object.keys(interfaces)) {
      for (const iface of interfaces[name] || []) {
        // 跳过内部地址和非 IPv4
        if (iface.internal || iface.family !== 'IPv4') continue

        // 优先使用 en0 (macOS) 或 eth0 (Linux)
        if (name === 'en0' || name === 'eth0') {
          return iface.address
        }
      }
    }

    // 返回第一个可用的外部 IPv4 地址
    for (const name of Object.keys(interfaces)) {
      for (const iface of interfaces[name] || []) {
        if (!iface.internal && iface.family === 'IPv4') {
          return iface.address
        }
      }
    }

    return '127.0.0.1'
  }

  /**
   * 辅助函数：睡眠
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }

  /**
   * 检查进程是否还在运行
   */
  private isProcessRunning(pid: number): boolean {
    try {
      // 发送信号 0 不会真正杀死进程，只是检查进程是否存在
      process.kill(pid, 0)
      return true
    } catch {
      return false
    }
  }
}
