import React from 'react'
import { FileText, Folder, FilePlus, FileEdit, FileX } from 'lucide-react'
import type { FileChange, ToolCall } from '@shared/types/database'
import './Context.css'

interface ContextProps {
  fileChanges?: FileChange[]
  toolCalls?: ToolCall[]
}

function getChangeIcon(changeType: string) {
  switch (changeType) {
    case 'created':
      return FilePlus
    case 'modified':
      return FileEdit
    case 'deleted':
      return FileX
    default:
      return FileText
  }
}

export function Context({ fileChanges = [], toolCalls = [] }: ContextProps) {
  const hasContent = fileChanges.length > 0 || toolCalls.length > 0

  if (!hasContent) {
    return (
      <div className="context-empty">
        <div className="context-placeholder">
          <FileText size={20} />
          <Folder size={20} />
        </div>
        <p className="context-hint">Track the tools and files in use as Claude works.</p>
      </div>
    )
  }

  return (
    <div className="context-list">
      {fileChanges.map((change) => {
        const Icon = getChangeIcon(change.change_type)
        const filename = change.file_path.split('/').pop() || 'file'

        return (
          <div key={change.id} className={`context-item file-change ${change.change_type}`}>
            <Icon size={14} />
            <span className="context-name">{filename}</span>
          </div>
        )
      })}

      {toolCalls.map((call) => (
        <div key={call.id} className={`context-item tool-call ${call.state}`}>
          <span className="tool-icon">🔌</span>
          <span className="context-name">{call.tool_name}</span>
          {call.state === 'running' && <span className="status-dot running" />}
        </div>
      ))}
    </div>
  )
}
