import React, { useState, useEffect, useRef } from 'react'
import { Progress } from '../Progress/Progress'
import { Artifacts } from '../Artifacts/Artifacts'
import { Context } from '../Context/Context'
import { ContainerFiles } from '../Context/ContainerFiles'
import { Outfile } from '../Context/Outfile'
import { CollapseButton } from '../common/CollapseButton'
import { CollapsibleSection } from './CollapsibleSection'
import { useLayoutStore } from '../../stores/layoutStore'
import './Inspector.css'

const MIN_WIDTH = 240
const MAX_WIDTH = 500
const DEFAULT_WIDTH = 260

export function Inspector() {
  const { inspectorCollapsed, toggleInspector } = useLayoutStore()
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const [isResizing, setIsResizing] = useState(false)
  const inspectorRef = useRef<HTMLElement>(null)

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

      <CollapsibleSection icon="checklist" title="Progress" defaultExpanded={true}>
        <Progress />
      </CollapsibleSection>

      <CollapsibleSection
        icon="folder"
        title="Container Files"
        hint="Files in container workspace"
        defaultExpanded={true}
      >
        <ContainerFiles />
      </CollapsibleSection>

      <CollapsibleSection
        icon="download_done"
        title="Deliverables"
        hint="Files downloaded to local outfile"
        defaultExpanded={true}
      >
        <Outfile />
      </CollapsibleSection>

      <CollapsibleSection icon="history" title="Activity" defaultExpanded={false}>
        <Context />
      </CollapsibleSection>
    </aside>
  )
}
