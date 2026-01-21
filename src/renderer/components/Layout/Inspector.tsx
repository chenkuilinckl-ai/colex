import React, { useState, useEffect, useRef } from 'react'
import { Progress } from '../Progress/Progress'
import { Context } from '../Context/Context'
import { WorkspacePanel, useWorkspaceCounts } from '../Workspace/WorkspacePanel'
import { CollapseButton } from '../common/CollapseButton'
import { CollapsibleSection } from './CollapsibleSection'
import { useLayoutStore } from '../../stores/layoutStore'
import { useTodoStats, useToolUsage } from '../../stores/inspectorStore'
import './Inspector.css'

const MIN_WIDTH = 260
const MAX_WIDTH = 600
const DEFAULT_WIDTH = 300

export function Inspector() {
  const { inspectorCollapsed, toggleInspector } = useLayoutStore()
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const [isResizing, setIsResizing] = useState(false)
  const inspectorRef = useRef<HTMLElement>(null)

  // Get summary data
  const todoStats = useTodoStats()
  const workspaceCounts = useWorkspaceCounts()
  const toolUsage = useToolUsage()

  // Load saved width from localStorage
  useEffect(() => {
    const savedWidth = localStorage.getItem('inspector-width')
    if (savedWidth) {
      setWidth(parseInt(savedWidth, 10))
    }
  }, [])

  // Save width to localStorage
  useEffect(() => {
    localStorage.setItem('inspector-width', width.toString())
  }, [width])

  // Handle mouse move for resizing
  useEffect(() => {
    if (!isResizing) return

    const handleMouseMove = (e: MouseEvent) => {
      if (!inspectorRef.current) return
      const rect = inspectorRef.current.getBoundingClientRect()
      const newWidth = rect.right - e.clientX
      const clampedWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, newWidth))
      setWidth(clampedWidth)
    }

    const handleMouseUp = () => {
      setIsResizing(false)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isResizing])

  // Build summary strings
  const progressSummary = todoStats.total > 0
    ? `${todoStats.completed}/${todoStats.total}`
    : null

  const workspaceSummary = workspaceCounts.totalCount > 0
    ? `${workspaceCounts.totalCount} files`
    : null

  const executionSummary = toolUsage.length > 0
    ? `${toolUsage.length} tools`
    : null

  return (
    <aside
      ref={inspectorRef}
      className={`inspector ${inspectorCollapsed ? 'collapsed' : ''}`}
      style={{ width: inspectorCollapsed ? '40px' : `${width}px` }}
    >
      {/* Resize handle */}
      <div
        className="inspector-resize-handle"
        onMouseDown={() => setIsResizing(true)}
        style={{ cursor: isResizing ? 'col-resize' : 'ew-resize' }}
      />

      <CollapseButton
        collapsed={inspectorCollapsed}
        onToggle={toggleInspector}
        position="right"
      />

      <CollapsibleSection
        icon="checklist"
        title="Progress"
        summary={progressSummary}
        defaultExpanded={true}
      >
        <Progress />
      </CollapsibleSection>

      <CollapsibleSection
        icon="workspaces"
        title="Workspace"
        summary={workspaceSummary}
        defaultExpanded={true}
      >
        <WorkspacePanel />
      </CollapsibleSection>

      <CollapsibleSection
        icon="timeline"
        title="Activity"
        summary={executionSummary}
        defaultExpanded={false}
      >
        <Context />
      </CollapsibleSection>
    </aside>
  )
}
