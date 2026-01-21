/**
 * Tool Grouping Algorithm
 *
 * Groups related tool calls together based on:
 * 1. Temporal proximity (within TIME_WINDOW)
 * 2. Operational relevance (file path, operation type)
 * 3. Tool metadata and category
 */

export interface ToolPart {
  id: string
  type: 'tool'
  tool: string
  callID: string
  state: {
    status: 'pending' | 'running' | 'completed' | 'error'
    input?: Record<string, unknown>
    output?: string
    error?: string
    title?: string
    time?: {
      start: number
      end?: number
    }
    metadata?: {
      filepath?: string
      [key: string]: unknown
    }
  }
}

export type ToolGroupCategory = 'file-ops' | 'search' | 'execution' | 'interactive' | 'mixed'

export interface ToolGroup {
  id: string
  startTime: number
  endTime?: number
  tools: ToolPart[]
  category: ToolGroupCategory
  relatedPath?: string
  totalDuration: number
}

/**
 * Tool Metadata System
 * Defines properties for each tool type
 */
export interface ToolMeta {
  category: ToolGroupCategory
  canGroup: boolean
  icon: string
  displayName: string
  description?: string
}

export const TOOL_METADATA: Record<string, ToolMeta> = {
  // File Operations
  read: { category: 'file-ops', canGroup: true, icon: 'description', displayName: 'Read' },
  edit: { category: 'file-ops', canGroup: true, icon: 'edit', displayName: 'Edit' },
  write: { category: 'file-ops', canGroup: true, icon: 'save', displayName: 'Write' },
  glob: { category: 'file-ops', canGroup: true, icon: 'folder_open', displayName: 'Find' },
  notebookedit: { category: 'file-ops', canGroup: true, icon: 'code', displayName: 'Notebook' },

  // Search
  grep: { category: 'search', canGroup: true, icon: 'search', displayName: 'Search' },
  websearch: { category: 'search', canGroup: true, icon: 'travel_explore', displayName: 'Web Search' },
  webfetch: { category: 'search', canGroup: true, icon: 'download', displayName: 'Fetch' },

  // Execution
  bash: { category: 'execution', canGroup: true, icon: 'terminal', displayName: 'Execute' },
  task: { category: 'execution', canGroup: true, icon: 'assignment', displayName: 'Task' },
  skill: { category: 'execution', canGroup: true, icon: 'auto_awesome', displayName: 'Skill' },

  // Interactive (never group)
  askuserquestion: { category: 'interactive', canGroup: false, icon: 'help', displayName: 'Question' },
  question: { category: 'interactive', canGroup: false, icon: 'help', displayName: 'Question' },
  todowrite: { category: 'interactive', canGroup: false, icon: 'checklist', displayName: 'Todo' },
  enterplanmode: { category: 'interactive', canGroup: false, icon: 'edit_note', displayName: 'Plan Mode' },
  exitplanmode: { category: 'interactive', canGroup: false, icon: 'check', displayName: 'Exit Plan' }
}

/**
 * Get tool metadata
 */
export function getToolMeta(toolName: string): ToolMeta {
  const name = toolName.toLowerCase()
  return TOOL_METADATA[name] || {
    category: 'mixed',
    canGroup: true,
    icon: 'widgets',
    displayName: toolName
  }
}

/**
 * Check if a tool is interactive (should not be grouped)
 */
export function isInteractiveTool(part: ToolPart): boolean {
  const meta = getToolMeta(part.tool)
  return meta.category === 'interactive' || !meta.canGroup
}

const TIME_WINDOW = 1000 // 1 second
const FILE_OPERATION_TOOLS = ['read', 'edit', 'write', 'glob', 'notebookedit']
const SEARCH_TOOLS = ['grep', 'glob', 'websearch', 'webfetch']
const EXECUTION_TOOLS = ['bash', 'task', 'skill']

/**
 * Extract file path from tool input or metadata
 */
function extractPath(tool: ToolPart): string | null {
  // Check metadata first
  if (tool.state.metadata?.filepath) {
    return tool.state.metadata.filepath as string
  }

  // Check common input fields
  const input = tool.state.input
  if (!input) return null

  // Try common parameter names
  const pathFields = ['file_path', 'filepath', 'path', 'notebook_path']
  for (const field of pathFields) {
    if (input[field] && typeof input[field] === 'string') {
      return input[field] as string
    }
  }

  return null
}

/**
 * Categorize tool by its type (using metadata)
 */
function categorize(tool: ToolPart): ToolGroupCategory {
  const meta = getToolMeta(tool.tool)
  return meta.category
}

/**
 * Check if two tools are related
 */
function isRelated(tool: ToolPart, existingTools: ToolPart[]): boolean {
  if (existingTools.length === 0) return false

  const toolPath = extractPath(tool)
  const toolCategory = categorize(tool)
  const toolName = tool.tool.toLowerCase()

  // Check if operating on the same file
  if (toolPath) {
    const hasSamePath = existingTools.some((t) => extractPath(t) === toolPath)
    if (hasSamePath) return true
  }

  // Check if part of a common operation chain
  // Example: Read -> Edit -> Write
  if (toolCategory === 'file-ops') {
    const hasFileOp = existingTools.some((t) => categorize(t) === 'file-ops')
    if (hasFileOp) return true
  }

  // Check if part of search chain
  // Example: Grep -> Read
  if (toolCategory === 'search' || toolName === 'read') {
    const hasSearchOrRead = existingTools.some((t) => {
      const tName = t.tool.toLowerCase()
      return categorize(t) === 'search' || tName === 'read'
    })
    if (hasSearchOrRead) return true
  }

  // Check if Task tool spawned other tools
  if (toolName === 'task' || existingTools.some((t) => t.tool.toLowerCase() === 'task')) {
    return true
  }

  return false
}

/**
 * Calculate total duration of a group
 */
function calculateGroupDuration(tools: ToolPart[]): number {
  let total = 0
  for (const tool of tools) {
    if (tool.state.time?.start && tool.state.time?.end) {
      total += tool.state.time.end - tool.state.time.start
    }
  }
  return total
}

/**
 * Determine the category of a group
 */
function determineGroupCategory(tools: ToolPart[]): ToolGroupCategory {
  const categories = tools.map(categorize)
  const uniqueCategories = Array.from(new Set(categories))

  if (uniqueCategories.length === 1) {
    return uniqueCategories[0]
  }

  // If mixed, prioritize by importance
  if (categories.includes('file-ops')) return 'file-ops'
  if (categories.includes('search')) return 'search'
  if (categories.includes('execution')) return 'execution'

  return 'mixed'
}

/**
 * Find common file path among tools
 */
function findCommonPath(tools: ToolPart[]): string | undefined {
  const paths = tools.map(extractPath).filter(Boolean) as string[]
  if (paths.length === 0) return undefined

  // Find most common path
  const pathCounts = new Map<string, number>()
  for (const p of paths) {
    pathCounts.set(p, (pathCounts.get(p) || 0) + 1)
  }

  let maxCount = 0
  let commonPath: string | undefined
  for (const [path, count] of pathCounts.entries()) {
    if (count > maxCount) {
      maxCount = count
      commonPath = path
    }
  }

  return maxCount > 1 ? commonPath : undefined
}

/**
 * Group tools based on temporal proximity and operational relevance
 */
export function groupTools(tools: ToolPart[]): ToolGroup[] {
  if (tools.length === 0) return []

  // Sort by start time
  const sorted = [...tools].sort((a, b) => {
    const aStart = a.state.time?.start || 0
    const bStart = b.state.time?.start || 0
    return aStart - bStart
  })

  // Ensure all tools have time information
  const withTime = sorted.map((tool, index) => ({
    ...tool,
    state: {
      ...tool.state,
      time: tool.state.time || {
        start: Date.now() + index * 100,
        end: Date.now() + index * 100 + 100
      }
    }
  }))

  const groups: ToolGroup[] = []

  for (const tool of withTime) {
    const lastGroup = groups[groups.length - 1]

    if (!lastGroup) {
      // First tool, create new group
      groups.push(createNewGroup(tool))
      continue
    }

    const timeDiff = (tool.state.time?.start || 0) - (lastGroup.endTime || 0)

    // Check if should join last group
    if (timeDiff < TIME_WINDOW && isRelated(tool, lastGroup.tools)) {
      lastGroup.tools.push(tool)
      lastGroup.endTime = tool.state.time?.end || tool.state.time?.start
      lastGroup.totalDuration = calculateGroupDuration(lastGroup.tools)
      lastGroup.category = determineGroupCategory(lastGroup.tools)
      lastGroup.relatedPath = findCommonPath(lastGroup.tools)
    } else {
      // Create new group
      groups.push(createNewGroup(tool))
    }
  }

  return groups
}

function createNewGroup(tool: ToolPart): ToolGroup {
  return {
    id: `group-${tool.id}`,
    startTime: tool.state.time?.start || Date.now(),
    endTime: tool.state.time?.end || tool.state.time?.start,
    tools: [tool],
    category: categorize(tool),
    relatedPath: extractPath(tool) || undefined,
    totalDuration: calculateGroupDuration([tool])
  }
}

/**
 * Format duration in human-readable format
 */
export function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${Math.round(ms)}ms`
  }

  const seconds = ms / 1000
  if (seconds < 60) {
    return `${seconds.toFixed(1)}s`
  }

  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = Math.round(seconds % 60)
  return `${minutes}m ${remainingSeconds}s`
}

/**
 * Get display name for tool (using metadata)
 */
export function getToolDisplayName(toolName: string): string {
  const meta = getToolMeta(toolName)
  return meta.displayName
}

/**
 * Get icon for tool (using metadata)
 */
export function getToolIcon(toolName: string): string {
  const meta = getToolMeta(toolName)
  return meta.icon
}
