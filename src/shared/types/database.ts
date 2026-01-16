export interface Session {
  id: string
  title: string
  project_path: string | null
  parent_id: string | null
  status: 'idle' | 'running' | 'completed' | 'error'
  created_at: string
  updated_at: string
}

export interface Message {
  id: string
  session_id: string
  role: 'user' | 'assistant'
  content: string
  cost: number | null
  tokens_input: number | null
  tokens_output: number | null
  created_at: string
}

export interface FileChange {
  id: number
  session_id: string
  file_path: string
  change_type: 'created' | 'modified' | 'deleted'
  snapshot: string | null
  created_at: string
}

export interface ToolCall {
  id: string
  session_id: string
  message_id: string
  tool_name: string
  tool_type: 'skill' | 'mcp' | 'builtin'
  state: 'pending' | 'running' | 'completed' | 'error'
  input: Record<string, any>
  output: Record<string, any>
  duration_ms: number | null
  created_at: string
}

export interface Artifact {
  id: number
  session_id: string
  file_path: string
  mime_type: string
  preview_data: string | null
  created_at: string
}

export interface Skill {
  id: string
  name: string
  description: string | null
  icon: string | null
  content: string
  triggers: {
    keywords: string[]
    patterns?: string[]
    fileTypes?: string[]
  }
  resources: {
    templates?: Array<{ name: string; content: string }>
    examples?: Array<{ input: string; output: string }>
    assets?: string[]
  }
  category: SkillCategory
  status: 'draft' | 'active' | 'disabled'
  is_builtin: boolean
  created_at: string
  updated_at: string
}

export type SkillCategory =
  | 'legal'
  | 'finance'
  | 'writing'
  | 'data'
  | 'translation'
  | 'research'
  | 'general'

export interface Connector {
  id: string
  name: string
  type: 'mcp' | 'skill'
  config: Record<string, any>
  enabled: boolean
  is_premium: boolean
  created_at: string
}

export interface SkillMarketItem {
  id: string
  name: string
  description: string | null
  icon: string | null
  category: SkillCategory
  author: string
  version: string
  rating: number
  download_count: number
  is_premium: boolean
  price: number | null
  preview_content: string | null
  synced_at: string
}
