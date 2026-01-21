/**
 * MCP (Model Context Protocol) 服务器类型定义
 */

// MCP 运行模式
export type MCPRunMode = 'local' | 'remote'

// MCP 服务器状态
export type MCPServerStatus = 'stopped' | 'starting' | 'running' | 'error' | 'connected'

// MCP 预设类型
export type MCPPresetType = 'playwright' | 'puppeteer' | 'filesystem' | 'custom'

// MCP 服务器配置（数据库存储）
export interface MCPServerConfig {
  id: string
  name: string                          // 显示名称
  type: MCPPresetType                   // 预设类型

  // 运行模式
  runMode: MCPRunMode

  // 本地模式配置
  command?: string[]                    // ["npx", "-y", "@playwright/mcp@latest"]
  args?: string[]                       // ["--headless"]
  environment?: Record<string, string>  // 环境变量

  // 远程模式配置
  remoteUrl?: string                    // 外部服务器 URL
  remoteHeaders?: Record<string, string>

  // 端口管理
  assignedPort?: number                 // 分配的本地端口

  // 状态控制
  enabled: boolean                      // 是否启用
  autoStart: boolean                    // 是否随 Docker 自动启动

  // 时间戳
  createdAt: string
  updatedAt: string
}

// MCP 服务器运行时状态
export interface MCPServerRuntime {
  id: string
  status: MCPServerStatus
  pid?: number
  port?: number
  lastError?: string
  connectedToOpenCode: boolean
  startedAt?: string
}

// MCP 服务器完整信息（配置 + 运行时状态）
export interface MCPServer extends MCPServerConfig {
  runtime: MCPServerRuntime
}

// MCP 预设模板
export interface MCPPreset {
  type: MCPPresetType
  name: string
  description: string
  icon: string
  command: string[]
  defaultArgs: string[]
  portOffset: number                    // 基础端口偏移
  healthEndpoint?: string               // 健康检查端点
  sseEndpoint: string                   // SSE 端点
  requiresPath?: boolean                // 是否需要用户指定路径
  requiresEnv?: string[]                // 需要的环境变量
}

// 预设 MCP 模板
export const MCP_PRESETS: Record<MCPPresetType, MCPPreset> = {
  playwright: {
    type: 'playwright',
    name: 'Playwright',
    description: '浏览器自动化，支持网页抓取、截图、表单填写',
    icon: 'web',
    command: ['npx', '-y', '@playwright/mcp@latest'],
    defaultArgs: ['--host', '0.0.0.0', '--allowed-hosts', '*'],
    portOffset: 0,
    healthEndpoint: '/',
    sseEndpoint: '/sse',
  },
  puppeteer: {
    type: 'puppeteer',
    name: 'Puppeteer',
    description: '轻量级浏览器自动化',
    icon: 'smart_toy',
    command: ['npx', '-y', '@anthropic-ai/mcp-server-puppeteer'],
    defaultArgs: ['--host', '0.0.0.0'],
    portOffset: 1,
    healthEndpoint: '/',
    sseEndpoint: '/sse',
  },
  filesystem: {
    type: 'filesystem',
    name: 'Filesystem',
    description: '本地文件系统访问',
    icon: 'folder',
    command: ['npx', '-y', '@anthropic-ai/mcp-server-filesystem'],
    defaultArgs: [],
    portOffset: 2,
    sseEndpoint: '/sse',
    requiresPath: true,
  },
  custom: {
    type: 'custom',
    name: '自定义',
    description: '自定义 MCP 服务器配置',
    icon: 'settings',
    command: [],
    defaultArgs: [],
    portOffset: 10,
    sseEndpoint: '/sse',
  },
}

// MCP 基础端口
export const MCP_BASE_PORT = 3100

// 根据类型获取默认端口
export function getDefaultPort(type: MCPPresetType): number {
  const preset = MCP_PRESETS[type]
  return MCP_BASE_PORT + (preset?.portOffset || 0)
}

// 创建默认 MCP 配置
export function createDefaultMCPConfig(
  type: MCPPresetType,
  overrides?: Partial<MCPServerConfig>
): Partial<MCPServerConfig> {
  const preset = MCP_PRESETS[type]
  const now = new Date().toISOString()

  return {
    name: preset.name,
    type,
    runMode: 'local',
    command: preset.command,
    args: preset.defaultArgs,
    assignedPort: getDefaultPort(type),
    enabled: true,
    autoStart: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}
