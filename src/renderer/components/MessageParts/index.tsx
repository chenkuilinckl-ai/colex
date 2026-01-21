import React, { useState, useCallback } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import Prism from 'prismjs'
import 'prismjs/components/prism-typescript'
import 'prismjs/components/prism-javascript'
import 'prismjs/components/prism-jsx'
import 'prismjs/components/prism-tsx'
import 'prismjs/components/prism-css'
import 'prismjs/components/prism-python'
import 'prismjs/components/prism-bash'
import 'prismjs/components/prism-json'
import 'prismjs/components/prism-yaml'
import 'prismjs/components/prism-markdown'
import 'prismjs/components/prism-sql'
import 'prismjs/components/prism-go'
import 'prismjs/components/prism-rust'
import { Icon } from '../common/Icon'
import './MessageParts.css'

// Part type definitions based on OpenCode SDK
export interface BasePart {
  id: string
  sessionID?: string
  messageID?: string
  type: string
}

export interface TextPart extends BasePart {
  type: 'text'
  text: string
}

export interface ReasoningPart extends BasePart {
  type: 'reasoning'
  text: string
  time?: { start: number; end?: number }
}

export interface FilePart extends BasePart {
  type: 'file'
  mime: string
  filename?: string
  url: string
}

export interface ToolPart extends BasePart {
  type: 'tool'
  callID: string
  tool: string
  state: {
    status: 'pending' | 'running' | 'completed' | 'error'
    input?: Record<string, unknown>
    output?: string
    error?: string
    title?: string
    time?: { start: number; end?: number }
    attachments?: FilePart[]
    metadata?: {
      preview?: string
      filepath?: string
      exists?: boolean
      truncated?: boolean
      diagnostics?: Record<string, unknown>
    }
  }
  metadata?: Record<string, unknown>
}

export interface StepStartPart extends BasePart {
  type: 'step-start'
}

export interface StepFinishPart extends BasePart {
  type: 'step-finish'
  reason: string
  cost: number
  tokens: {
    input: number
    output: number
    reasoning: number
    cache: { read: number; write: number }
  }
}

export interface PatchPart extends BasePart {
  type: 'patch'
  hash: string
  files: string[]
}

export interface AgentPart extends BasePart {
  type: 'agent'
  name: string
}

export interface SubtaskPart extends BasePart {
  type: 'subtask'
  prompt: string
  description: string
  agent: string
}

// Question Part - Interactive choice UI from OpenCode's question tool
export interface QuestionOption {
  label: string
  description?: string
}

export interface QuestionPart extends BasePart {
  type: 'question'
  header?: string
  question: string
  options: QuestionOption[]
  multiSelect?: boolean
  answered?: boolean
  selectedOptions?: string[]
}

export type MessagePart =
  | TextPart
  | ReasoningPart
  | FilePart
  | ToolPart
  | StepStartPart
  | StepFinishPart
  | PatchPart
  | AgentPart
  | SubtaskPart
  | QuestionPart

// Tool name to icon mapping (all built-in tools from OpenCode docs)
const TOOL_ICONS: Record<string, string> = {
  // File operations
  read: 'visibility',
  write: 'edit',
  edit: 'edit_note',
  patch: 'difference',
  // Search & navigation
  glob: 'folder_open',
  grep: 'search',
  list: 'list',
  lsp: 'code',
  // Execution
  bash: 'terminal',
  task: 'assignment',
  // Todo management
  todowrite: 'checklist',
  todoread: 'fact_check',
  // Web & external
  webfetch: 'language',
  websearch: 'travel_explore',
  // Skills & interaction
  skill: 'psychology',
  question: 'help',
  askuserquestion: 'help',
  // Default
  default: 'build'
}

// Get icon for tool
function getToolIcon(toolName: string): string {
  const name = toolName.toLowerCase()
  return TOOL_ICONS[name] || TOOL_ICONS.default
}

// Format tool name for display (all built-in tools from OpenCode docs)
function formatToolName(toolName: string): string {
  const names: Record<string, string> = {
    // File operations
    read: 'Read file',
    write: 'Write file',
    edit: 'Edit file',
    patch: 'Apply patch',
    // Search & navigation
    glob: 'Find files',
    grep: 'Search content',
    list: 'List directory',
    lsp: 'LSP query',
    // Execution
    bash: 'Run command',
    task: 'Subtask',
    // Todo management
    todowrite: 'Update tasks',
    todoread: 'Read tasks',
    // Web & external
    webfetch: 'Fetch page',
    websearch: 'Web search',
    // Skills & interaction
    skill: 'Load skill',
    question: 'Question',
    askuserquestion: 'Question'
  }
  return names[toolName.toLowerCase()] || toolName
}

// Code Block Component with Prism highlighting
function CodeBlock({ className, children }: { className?: string; children: React.ReactNode }) {
  const [copied, setCopied] = useState(false)
  const match = /language-(\w+)/.exec(className || '')
  const language = match ? match[1] : ''
  const code = String(children).replace(/\n$/, '')

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(code)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }, [code])

  // Highlight code with Prism
  let highlighted = code
  if (language && Prism.languages[language]) {
    try {
      highlighted = Prism.highlight(code, Prism.languages[language], language)
    } catch (e) {
      // Fallback to plain text
    }
  }

  return (
    <div className="code-block">
      <div className="code-header">
        <span className="code-language">{language || 'code'}</span>
        <button className="code-copy" onClick={handleCopy}>
          <Icon name={copied ? 'check' : 'content_copy'} size={14} />
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className={`code-content language-${language}`}>
        <code dangerouslySetInnerHTML={{ __html: highlighted }} />
      </pre>
    </div>
  )
}

// Inline code component
function InlineCode({ children }: { children: React.ReactNode }) {
  return <code className="inline-code">{children}</code>
}

// Text Part Component with Markdown rendering
export function TextPartView({ part }: { part: TextPart }) {
  return (
    <div className="part-text markdown-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children, ...props }) {
            const isInline = !className
            if (isInline) {
              return <InlineCode>{children}</InlineCode>
            }
            return <CodeBlock className={className}>{children}</CodeBlock>
          },
        }}
      >
        {part.text}
      </ReactMarkdown>
    </div>
  )
}

// Reasoning Part Component (Collapsible)
export function ReasoningPartView({ part }: { part: ReasoningPart }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="part-reasoning">
      <button className="reasoning-toggle" onClick={() => setExpanded(!expanded)}>
        <Icon name={expanded ? 'expand_less' : 'expand_more'} size={16} />
        <Icon name="psychology" size={14} />
        <span>Thinking</span>
        {part.time && (
          <span className="reasoning-time">
            {((part.time.end || Date.now()) - part.time.start) / 1000}s
          </span>
        )}
      </button>
      {expanded && (
        <div className="reasoning-content">
          {part.text}
        </div>
      )}
    </div>
  )
}

// File Part Component (supports both URL and local path)
export function FilePartView({ part }: { part: FilePart | any }) {
  const mime = part.mime || 'application/octet-stream'
  const filename = part.filename || part.name || 'file'
  const url = part.url || part.path

  const isImage = mime.startsWith('image/')
  const isPdf = mime === 'application/pdf'
  const isCode = mime.startsWith('text/') || filename?.match(/\.(ts|tsx|js|jsx|py|go|rs|java|cpp|c|h|css|html|json|yaml|yml|md)$/)

  // Check if this is a local file (has path but no url)
  const isLocalFile = part.path && !part.url

  return (
    <div className="part-file">
      <div className="file-header">
        <Icon name={isImage ? 'image' : isPdf ? 'picture_as_pdf' : isCode ? 'code' : 'description'} size={16} />
        <span className="file-name">{filename}</span>
        {isLocalFile && <span className="file-badge">Attached</span>}
        {!isLocalFile && url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="file-download">
            <Icon name="download" size={14} />
          </a>
        )}
      </div>
      {isImage && url && !isLocalFile && (
        <div className="file-preview">
          <img src={url} alt={filename} />
        </div>
      )}
    </div>
  )
}

// Tool Part Component
export function ToolPartView({ part }: { part: ToolPart }) {
  // Tools are expanded by default to show execution details
  const [expanded, setExpanded] = useState(true)
  const { state } = part
  const statusClass = state.status
  const toolName = part.tool.toLowerCase()

  // Get file preview from metadata (for read/write/edit tools)
  const hasFilePreview = state.metadata?.preview && (toolName === 'read' || toolName === 'write' || toolName === 'edit')

  // Get file path for quick actions (camelCase and snake_case support)
  const filePath = state.input?.filePath || state.input?.file_path || state.input?.path
  const hasFilePath = filePath != null && filePath !== ''
  const isFileOperation = (toolName === 'write' || toolName === 'edit' || toolName === 'read') && state.status === 'completed' && hasFilePath

  // Quick action handlers
  const handleOpenFile = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (filePath) {
      try {
        await window.electronAPI?.file?.openInEditor?.(String(filePath))
      } catch (error) {
        console.error('Failed to open file:', error)
      }
    }
  }

  const handleRevealFile = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (filePath) {
      try {
        await window.electronAPI?.file?.revealInFolder?.(String(filePath))
      } catch (error) {
        console.error('Failed to reveal file:', error)
      }
    }
  }

  return (
    <div className={`part-tool ${statusClass} ${toolName === 'todowrite' ? 'tool-todowrite' : ''}`.trim()}>
      {/* Special indicator for TodoWrite tools */}
      {toolName === 'todowrite' && state.status === 'completed' && (
        <div className="tool-indicator-badge">
          <Icon name="checklist" size={12} />
          <span>Tasks Updated</span>
        </div>
      )}

      <div className="tool-header" onClick={() => setExpanded(!expanded)}>
        <Icon name={getToolIcon(part.tool)} size={16} />
        <span className="tool-name">{formatToolName(part.tool)}</span>
        {state.title && <span className="tool-title">{state.title}</span>}
        <div className="tool-status">
          {state.status === 'pending' && <Icon name="schedule" size={14} />}
          {state.status === 'running' && <span className="spinner-small" />}
          {state.status === 'completed' && <Icon name="check_circle" size={14} className="success" />}
          {state.status === 'error' && <Icon name="error" size={14} className="error" />}
        </div>
        {/* Quick actions for file operations */}
        {isFileOperation && (
          <div className="tool-quick-actions">
            <button className="quick-action-btn" onClick={handleOpenFile} title="Open in editor">
              <Icon name="open_in_new" size={14} />
            </button>
            <button className="quick-action-btn" onClick={handleRevealFile} title="Reveal in folder">
              <Icon name="folder_open" size={14} />
            </button>
          </div>
        )}
        <Icon name={expanded ? 'expand_less' : 'expand_more'} size={16} className="expand-icon" />
      </div>

      {/* Inline file preview when collapsed */}
      {!expanded && hasFilePreview && (
        <div className="tool-preview">
          <pre className="tool-preview-code">{truncateOutput(state.metadata!.preview!, 150)}</pre>
        </div>
      )}

      {expanded && (
        <div className="tool-details">
          {state.input && Object.keys(state.input).length > 0 && (
            <div className="tool-section">
              <div className="tool-section-label">Input</div>
              <pre className="tool-code">{formatToolInput(part.tool, state.input)}</pre>
            </div>
          )}
          {state.output && (
            <div className="tool-section">
              <div className="tool-section-label">Output</div>
              <pre className="tool-code">{truncateOutput(state.output, 500)}</pre>
            </div>
          )}
          {state.error && (
            <div className="tool-section error">
              <div className="tool-section-label">Error</div>
              <pre className="tool-code">{state.error}</pre>
            </div>
          )}
          {/* Show file metadata info */}
          {state.metadata && (state.metadata.filepath || state.metadata.exists !== undefined) && (
            <div className="tool-metadata">
              {state.metadata.filepath && (
                <span className="metadata-item">
                  <Icon name="folder" size={12} />
                  {state.metadata.filepath}
                </span>
              )}
              {state.metadata.exists !== undefined && (
                <span className="metadata-item">
                  {state.metadata.exists ? 'File exists' : 'New file'}
                </span>
              )}
              {state.metadata.truncated && (
                <span className="metadata-item warning">
                  <Icon name="warning" size={12} />
                  Truncated
                </span>
              )}
            </div>
          )}
          {state.attachments && state.attachments.length > 0 && (
            <div className="tool-attachments">
              {state.attachments.map((file, i) => (
                <FilePartView key={i} part={file} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// Format tool input based on tool type
function formatToolInput(tool: string, input: Record<string, unknown>): string {
  const name = tool.toLowerCase()

  // Handle file operations (camelCase and snake_case from API)
  if (name === 'read' || name === 'write' || name === 'edit') {
    const filePath = input.filePath || input.file_path || input.path
    if (filePath) return String(filePath)
    return JSON.stringify(input, null, 2)
  }
  if (name === 'bash') {
    return (input.command as string) || JSON.stringify(input, null, 2)
  }
  if (name === 'glob') {
    const pattern = input.pattern || ''
    const path = input.path || ''
    return `${pattern} ${path}`.trim() || JSON.stringify(input, null, 2)
  }
  if (name === 'grep') {
    const pattern = input.pattern || ''
    const path = input.path || ''
    const glob = input.glob || ''
    let result = String(pattern)
    if (path) result += ` in ${path}`
    if (glob) result += ` (${glob})`
    return result || JSON.stringify(input, null, 2)
  }
  if (name === 'todowrite') {
    const todos = input.todos as any[]
    if (Array.isArray(todos)) {
      return todos.map(t => `${t.status === 'completed' ? '✓' : t.status === 'in_progress' ? '→' : '○'} ${t.content}`).join('\n')
    }
    return JSON.stringify(input, null, 2)
  }

  return JSON.stringify(input, null, 2)
}

// Truncate long output
function truncateOutput(output: string, maxLen: number): string {
  if (output.length <= maxLen) return output
  return output.slice(0, maxLen) + '\n... (truncated)'
}

// Step Finish Part Component (Cost/Token summary)
export function StepFinishPartView({ part }: { part: StepFinishPart }) {
  return (
    <div className="part-step-finish">
      <div className="step-stat">
        <Icon name="payments" size={12} />
        <span>${part.cost.toFixed(4)}</span>
      </div>
      <div className="step-stat">
        <Icon name="input" size={12} />
        <span>{part.tokens.input.toLocaleString()} in</span>
      </div>
      <div className="step-stat">
        <Icon name="output" size={12} />
        <span>{part.tokens.output.toLocaleString()} out</span>
      </div>
      {part.tokens.reasoning > 0 && (
        <div className="step-stat">
          <Icon name="psychology" size={12} />
          <span>{part.tokens.reasoning.toLocaleString()} reasoning</span>
        </div>
      )}
    </div>
  )
}

// Patch Part Component (File changes)
export function PatchPartView({ part }: { part: PatchPart }) {
  return (
    <div className="part-patch">
      <div className="patch-header">
        <Icon name="difference" size={16} />
        <span>File changes ({part.files.length} files)</span>
      </div>
      <div className="patch-files">
        {part.files.map((file, i) => (
          <div key={i} className="patch-file">
            <Icon name="description" size={14} />
            <span>{file}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// Agent Part Component
export function AgentPartView({ part }: { part: AgentPart }) {
  return (
    <div className="part-agent">
      <Icon name="smart_toy" size={14} />
      <span>Agent: {part.name}</span>
    </div>
  )
}

// Subtask Part Component
export function SubtaskPartView({ part }: { part: SubtaskPart }) {
  return (
    <div className="part-subtask">
      <div className="subtask-header">
        <Icon name="subdirectory_arrow_right" size={16} />
        <span className="subtask-agent">{part.agent}</span>
      </div>
      <div className="subtask-desc">{part.description}</div>
    </div>
  )
}

// Question Part Component - Interactive choice UI
export function QuestionPartView({
  part,
  onSelectAnswer
}: {
  part: QuestionPart
  onSelectAnswer?: (partId: string, selectedOptions: string[]) => void
}) {
  const [selectedOptions, setSelectedOptions] = useState<string[]>(part.selectedOptions || [])
  const [showOtherInput, setShowOtherInput] = useState(false)
  const [otherText, setOtherText] = useState('')
  const isAnswered = part.answered || false

  const handleOptionClick = (optionLabel: string) => {
    if (isAnswered) return

    console.log('[QuestionPartView] handleOptionClick:', {
      optionLabel,
      isAnswered,
      multiSelect: part.multiSelect,
      partId: part.id
    })

    // Handle "Other" option
    if (optionLabel === 'Other') {
      setShowOtherInput(true)
      setSelectedOptions(['Other'])
      return
    }

    // Hide other input if switching from "Other" to predefined option
    if (showOtherInput) {
      setShowOtherInput(false)
      setOtherText('')
    }

    let newSelection: string[]
    if (part.multiSelect) {
      // Toggle selection for multi-select
      if (selectedOptions.includes(optionLabel)) {
        newSelection = selectedOptions.filter(o => o !== optionLabel)
      } else {
        newSelection = [...selectedOptions, optionLabel]
      }
      setSelectedOptions(newSelection)
      console.log('[QuestionPartView] Multi-select updated:', newSelection)
    } else {
      // Single select - immediately submit
      newSelection = [optionLabel]
      setSelectedOptions(newSelection)
      console.log('[QuestionPartView] Single-select, calling onSelectAnswer:', newSelection)
      onSelectAnswer?.(part.id, newSelection)
    }
  }

  const handleSubmit = () => {
    if (!isAnswered) {
      console.log('[QuestionPartView] handleSubmit called:', {
        partId: part.id,
        selectedOptions,
        showOtherInput,
        otherText
      })
      // If "Other" is selected, send custom text
      if (showOtherInput && otherText.trim()) {
        console.log('[QuestionPartView] Submitting other text:', otherText.trim())
        onSelectAnswer?.(part.id, [otherText.trim()])
      } else if (selectedOptions.length > 0) {
        console.log('[QuestionPartView] Submitting selected options:', selectedOptions)
        onSelectAnswer?.(part.id, selectedOptions)
      }
    }
  }

  const handleOtherSubmit = () => {
    if (otherText.trim() && !isAnswered) {
      onSelectAnswer?.(part.id, [otherText.trim()])
    }
  }

  return (
    <div className={`part-question ${isAnswered ? 'answered' : ''}`}>
      {part.header && (
        <div className="question-header">
          <Icon name="help_outline" size={14} />
          <span>{part.header}</span>
        </div>
      )}
      <div className="question-text">{part.question}</div>
      <div className="question-options">
        {part.options.map((option, idx) => {
          const isSelected = selectedOptions.includes(option.label)
          const letter = String.fromCharCode(65 + idx) // A, B, C, D...

          return (
            <button
              key={option.label}
              className={`question-option ${isSelected ? 'selected' : ''} ${isAnswered ? 'disabled' : ''}`}
              onClick={() => handleOptionClick(option.label)}
              disabled={isAnswered}
            >
              <span className="option-letter">{letter}</span>
              <div className="option-content">
                <span className="option-label">{option.label}</span>
                {option.description && (
                  <span className="option-description">{option.description}</span>
                )}
              </div>
              {isSelected && <Icon name="check" size={16} className="option-check" />}
            </button>
          )
        })}
        {/* Always show "Other" option for custom input */}
        {!isAnswered && (
          <button
            key="other"
            className={`question-option ${showOtherInput ? 'selected' : ''}`}
            onClick={() => handleOptionClick('Other')}
          >
            <span className="option-letter">{String.fromCharCode(65 + part.options.length)}</span>
            <div className="option-content">
              <span className="option-label">Other</span>
              <span className="option-description">Provide custom input</span>
            </div>
            {showOtherInput && <Icon name="check" size={16} className="option-check" />}
          </button>
        )}
      </div>
      {/* Custom text input for "Other" option */}
      {showOtherInput && !isAnswered && (
        <div className="question-other-input">
          <textarea
            className="other-text-input"
            placeholder="Enter your custom response..."
            value={otherText}
            onChange={(e) => setOtherText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleOtherSubmit()
              }
            }}
            autoFocus
          />
          <button className="question-submit" onClick={handleOtherSubmit} disabled={!otherText.trim()}>
            <Icon name="send" size={14} />
            <span>Submit</span>
          </button>
        </div>
      )}
      {part.multiSelect && !isAnswered && !showOtherInput && selectedOptions.length > 0 && (
        <button className="question-submit" onClick={handleSubmit}>
          <Icon name="send" size={14} />
          <span>Submit ({selectedOptions.length} selected)</span>
        </button>
      )}
      {isAnswered && (
        <div className="question-answered">
          <Icon name="check_circle" size={14} />
          <span>Answered: {part.selectedOptions?.join(', ')}</span>
        </div>
      )}
    </div>
  )
}

// Part Renderer Props
export interface PartRendererProps {
  part: any
  onSelectAnswer?: (partId: string, selectedOptions: string[]) => void
}

// Helper: Convert tool-based question to QuestionPart format
function convertToolToQuestion(part: ToolPart): QuestionPart | null {
  const input = part.state?.input
  if (!input?.questions || !Array.isArray(input.questions)) return null

  // OpenCode question tool has array of questions, we show the first one
  const q = input.questions[0]
  if (!q) return null

  return {
    id: part.id,
    sessionID: part.sessionID,
    messageID: part.messageID,
    type: 'question',
    header: q.header,
    question: q.question,
    options: (q.options || []).map((opt: any) => ({
      label: opt.label,
      description: opt.description
    })),
    multiSelect: q.multiSelect || false,
    answered: part.state?.status === 'completed',
    selectedOptions: part.state?.output ? [part.state.output] : undefined
  }
}

// Main Part Renderer
export function PartRenderer({ part, onSelectAnswer }: PartRendererProps) {
  // Handle question tool specially - render as interactive question UI
  if (part.type === 'tool' && part.tool?.toLowerCase() === 'question') {
    const questionPart = convertToolToQuestion(part as ToolPart)
    if (questionPart) {
      return <QuestionPartView part={questionPart} onSelectAnswer={onSelectAnswer} />
    }
  }

  // Handle AskUserQuestion tool (alternative name)
  if (part.type === 'tool' && part.tool?.toLowerCase() === 'askuserquestion') {
    const questionPart = convertToolToQuestion(part as ToolPart)
    if (questionPart) {
      return <QuestionPartView part={questionPart} onSelectAnswer={onSelectAnswer} />
    }
  }

  switch (part.type) {
    case 'text':
      return <TextPartView part={part as TextPart} />
    case 'reasoning':
      return <ReasoningPartView part={part as ReasoningPart} />
    case 'file':
      return <FilePartView part={part as FilePart} />
    case 'tool':
      return <ToolPartView part={part as ToolPart} />
    case 'step-finish':
      return <StepFinishPartView part={part as StepFinishPart} />
    case 'patch':
      return <PatchPartView part={part as PatchPart} />
    case 'agent':
      return <AgentPartView part={part as AgentPart} />
    case 'subtask':
      return <SubtaskPartView part={part as SubtaskPart} />
    case 'question':
      return <QuestionPartView part={part as QuestionPart} onSelectAnswer={onSelectAnswer} />
    case 'step-start':
      return null // Hidden
    default:
      // Unknown type - show as JSON if has content
      if (part.text) {
        return <div className="part-text">{part.text}</div>
      }
      console.log('Unknown part type:', part.type, part)
      return null
  }
}

// Export ToolGroupView for grouped tool rendering
export { ToolGroupView } from './ToolGroupView'
