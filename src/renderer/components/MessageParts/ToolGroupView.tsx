import React, { useState, useMemo } from 'react'
import { Icon } from '../common/Icon'
import { ToolPart } from './index'
import { ToolPartView } from './index'
import {
  ToolGroup,
  formatDuration,
  getToolDisplayName,
  getToolIcon,
  getToolMeta
} from '../../utils/toolGrouping'
import './ToolGroupView.css'

interface ToolGroupViewProps {
  group: ToolGroup
}

/**
 * Get category icon based on group category
 */
function getCategoryIcon(category: string): string {
  switch (category) {
    case 'file-ops':
      return 'description'
    case 'search':
      return 'search'
    case 'execution':
      return 'play_arrow'
    case 'interactive':
      return 'help'
    default:
      return 'widgets'
  }
}

/**
 * Get category label
 */
function getCategoryLabel(category: string): string {
  switch (category) {
    case 'file-ops':
      return 'File Operations'
    case 'search':
      return 'Search'
    case 'execution':
      return 'Execution'
    case 'interactive':
      return 'Interactive'
    default:
      return 'Mixed Operations'
  }
}

/**
 * Format file path for display (show only filename or last 2 segments)
 */
function formatPath(path: string): string {
  const segments = path.split('/')
  if (segments.length <= 2) return path
  return `.../${segments.slice(-2).join('/')}`
}

/**
 * Get overall group status
 */
function getGroupStatus(tools: ToolPart[]): 'pending' | 'running' | 'completed' | 'error' {
  if (tools.some(t => t.state.status === 'error')) return 'error'
  if (tools.some(t => t.state.status === 'running')) return 'running'
  if (tools.every(t => t.state.status === 'completed')) return 'completed'
  return 'pending'
}

/**
 * ToolGroupView Component
 * Displays grouped tool calls as a flow card (collapsed) or timeline (expanded)
 */
export function ToolGroupView({ group }: ToolGroupViewProps) {
  const [expanded, setExpanded] = useState(false)
  const { tools, category, relatedPath, totalDuration } = group

  const groupStatus = useMemo(() => getGroupStatus(tools), [tools])
  const categoryIcon = getCategoryIcon(category)
  const categoryLabel = getCategoryLabel(category)

  // Create flow chain for collapsed view: "Read → Edit → Write"
  const flowChain = useMemo(() => {
    const uniqueTools = Array.from(new Set(tools.map(t => t.tool)))
    return uniqueTools.map(getToolDisplayName).join(' → ')
  }, [tools])

  return (
    <div className={`tool-group ${groupStatus} ${expanded ? 'expanded' : ''}`}>
      {/* Collapsed Flow Card Header */}
      <div className="tool-group-header" onClick={() => setExpanded(!expanded)}>
        <div className="tool-group-header-left">
          <Icon name={categoryIcon} size={16} className="category-icon" />
          <span className="category-label">{categoryLabel}</span>
          <span className="tool-count">{tools.length} {tools.length === 1 ? 'tool' : 'tools'}</span>
        </div>

        <div className="tool-group-header-center">
          <span className="flow-chain">{flowChain}</span>
          {relatedPath && (
            <span className="related-path" title={relatedPath}>
              <Icon name="folder" size={12} />
              {formatPath(relatedPath)}
            </span>
          )}
        </div>

        <div className="tool-group-header-right">
          {totalDuration > 0 && (
            <span className="group-duration">{formatDuration(totalDuration)}</span>
          )}
          <div className="group-status-indicator">
            {groupStatus === 'pending' && <Icon name="schedule" size={14} />}
            {groupStatus === 'running' && <span className="spinner-small" />}
            {groupStatus === 'completed' && <Icon name="check_circle" size={14} className="success" />}
            {groupStatus === 'error' && <Icon name="error" size={14} className="error" />}
          </div>
          <Icon name={expanded ? 'expand_less' : 'expand_more'} size={16} className="expand-icon" />
        </div>
      </div>

      {/* Expanded Timeline View */}
      {expanded && (
        <div className="tool-group-timeline">
          {tools.map((tool, index) => {
            const toolIcon = getToolIcon(tool.tool)
            const toolName = getToolDisplayName(tool.tool)
            const duration = tool.state.time?.start && tool.state.time?.end
              ? tool.state.time.end - tool.state.time.start
              : null

            return (
              <div key={tool.id} className="timeline-item">
                {/* Timeline connector line */}
                {index > 0 && <div className="timeline-connector" />}

                {/* Timeline dot with tool icon */}
                <div className={`timeline-dot ${tool.state.status}`}>
                  <Icon name={toolIcon} size={10} className="timeline-dot-icon" />
                </div>

                {/* Tool summary row */}
                <div className="timeline-summary">
                  <span className="timeline-tool-name">{toolName}</span>
                  {tool.state.metadata?.filepath && (
                    <span className="timeline-file-path">
                      {formatPath(tool.state.metadata.filepath as string)}
                    </span>
                  )}
                  {duration && (
                    <span className="timeline-duration">{formatDuration(duration)}</span>
                  )}
                </div>

                {/* Tool content (expandable detail) */}
                <div className="timeline-content">
                  <ToolPartView part={tool} />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
