import React, { useState } from 'react'
import { Icon } from '../common/Icon'
import { useToolUsage, useFileChanges, useMCPUsage, useSkillUsage } from '../../stores/inspectorStore'
import { usePreviewStore } from '../../stores/previewStore'
import './Context.css'

// Get icon for file change type
function getChangeIcon(changeType: string): string {
  switch (changeType) {
    case 'created':
      return 'note_add'
    case 'modified':
      return 'edit_document'
    case 'deleted':
      return 'delete'
    default:
      return 'description'
  }
}

// Get icon for tool (synced with MessageParts TOOL_ICONS)
function getToolIcon(toolName: string): string {
  const icons: Record<string, string> = {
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
    askuserquestion: 'help'
  }
  return icons[toolName.toLowerCase()] || 'build'
}

// Format tool name (synced with MessageParts formatToolName)
function formatToolName(toolName: string): string {
  const names: Record<string, string> = {
    read: 'Read file',
    write: 'Write file',
    edit: 'Edit file',
    patch: 'Apply patch',
    glob: 'Find files',
    grep: 'Search content',
    list: 'List directory',
    lsp: 'LSP query',
    bash: 'Run command',
    task: 'Subtask',
    todowrite: 'Update tasks',
    todoread: 'Read tasks',
    webfetch: 'Fetch page',
    websearch: 'Web search',
    skill: 'Load skill',
    question: 'Question',
    askuserquestion: 'Question'
  }
  return names[toolName.toLowerCase()] || toolName
}

export function Context() {
  const toolUsage = useToolUsage()
  const fileChanges = useFileChanges()
  const mcpUsage = useMCPUsage()
  const skillUsage = useSkillUsage()
  const [activeTab, setActiveTab] = useState<'tools' | 'connectors' | 'skills'>('tools')
  const { openPreview } = usePreviewStore()

  // Handle preview file
  const handlePreviewFile = async (path: string) => {
    const filename = path.split('/').pop() || 'file'
    await openPreview({
      id: `context-${Date.now()}`,
      path,
      name: filename
    })
  }

  const hasContent = toolUsage.length > 0 || fileChanges.length > 0 || mcpUsage.length > 0 || skillUsage.length > 0

  if (!hasContent) {
    return (
      <div className="context-empty">
        <div className="context-placeholder">
          <Icon name="description" size={18} />
          <Icon name="extension" size={18} />
          <Icon name="auto_awesome" size={18} />
        </div>
        <p className="context-hint">Activity will appear here</p>
      </div>
    )
  }

  // Filter out MCP and Skill calls from regular tools
  const mcpToolIds = new Set(mcpUsage.map(m => m.id))
  const skillToolIds = new Set(skillUsage.map(s => s.id))
  const regularTools = toolUsage.filter(t => !mcpToolIds.has(t.id) && !skillToolIds.has(t.id))

  // Count running items
  const runningCount = regularTools.filter(t => t.status === 'running').length
  const runningMCPCount = mcpUsage.filter(m => m.status === 'running').length
  const runningSkillCount = skillUsage.filter(s => s.status === 'running').length

  return (
    <div className="context-container">
      {/* Tabs */}
      <div className="context-tabs">
        <button
          className={`context-tab ${activeTab === 'tools' ? 'active' : ''}`}
          onClick={() => setActiveTab('tools')}
        >
          <Icon name="build" size={14} />
          <span>Tools</span>
          {runningCount > 0 && <span className="tab-badge running">{runningCount}</span>}
          {runningCount === 0 && regularTools.length > 0 && (
            <span className="tab-badge">{regularTools.length}</span>
          )}
        </button>
        <button
          className={`context-tab ${activeTab === 'connectors' ? 'active' : ''}`}
          onClick={() => setActiveTab('connectors')}
        >
          <Icon name="extension" size={14} />
          <span>Connectors</span>
          {runningMCPCount > 0 && <span className="tab-badge running">{runningMCPCount}</span>}
          {runningMCPCount === 0 && mcpUsage.length > 0 && (
            <span className="tab-badge">{mcpUsage.length}</span>
          )}
        </button>
        <button
          className={`context-tab ${activeTab === 'skills' ? 'active' : ''}`}
          onClick={() => setActiveTab('skills')}
        >
          <Icon name="auto_awesome" size={14} />
          <span>Skills</span>
          {runningSkillCount > 0 && <span className="tab-badge running">{runningSkillCount}</span>}
          {runningSkillCount === 0 && skillUsage.length > 0 && (
            <span className="tab-badge">{skillUsage.length}</span>
          )}
        </button>
      </div>

      {/* Tool Usage List */}
      {activeTab === 'tools' && (
        <div className="context-list">
          {regularTools.length === 0 ? (
            <p className="context-empty-tab">No tool calls</p>
          ) : (
            regularTools.map((tool) => {
              const duration = tool.endTime && tool.startTime
                ? ((tool.endTime - tool.startTime) / 1000).toFixed(1)
                : null

              return (
                <div key={tool.id} className={`context-item tool-item ${tool.status}`}>
                  <Icon name={getToolIcon(tool.tool)} size={14} />
                  <div className="context-info">
                    <span className="context-name">{formatToolName(tool.tool)}</span>
                    {tool.title && <span className="context-detail">{tool.title}</span>}
                  </div>
                  <div className="context-status">
                    {tool.status === 'running' && <span className="spinner-tiny" />}
                    {tool.status === 'completed' && <Icon name="check" size={12} className="success" />}
                    {tool.status === 'error' && <Icon name="error" size={12} className="error" />}
                    {duration && <span className="context-duration">{duration}s</span>}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {/* Connectors (MCP) List */}
      {activeTab === 'connectors' && (
        <div className="context-list">
          {mcpUsage.length === 0 ? (
            <p className="context-empty-tab">No MCP connector calls</p>
          ) : (
            mcpUsage.map((mcp) => (
              <div key={mcp.id} className={`context-item tool-item ${mcp.status}`}>
                <Icon name="extension" size={14} />
                <div className="context-info">
                  <span className="context-name">{mcp.serverName}</span>
                  <span className="context-detail">{mcp.toolName}</span>
                </div>
                <div className="context-status">
                  {mcp.status === 'running' && <span className="spinner-tiny" />}
                  {mcp.status === 'completed' && <Icon name="check" size={12} className="success" />}
                  {mcp.status === 'error' && <Icon name="error" size={12} className="error" />}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Skills List */}
      {activeTab === 'skills' && (
        <div className="context-list">
          {skillUsage.length === 0 ? (
            <p className="context-empty-tab">No skill invocations</p>
          ) : (
            skillUsage.map((skill) => (
              <div key={skill.id} className={`context-item tool-item ${skill.status}`}>
                <Icon name="auto_awesome" size={14} />
                <div className="context-info">
                  <span className="context-name">{skill.skillName}</span>
                  <span className="context-detail">
                    {new Date(skill.timestamp).toLocaleTimeString()}
                  </span>
                </div>
                <div className="context-status">
                  {skill.status === 'running' && <span className="spinner-tiny" />}
                  {skill.status === 'completed' && <Icon name="check" size={12} className="success" />}
                  {skill.status === 'error' && <Icon name="error" size={12} className="error" />}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
