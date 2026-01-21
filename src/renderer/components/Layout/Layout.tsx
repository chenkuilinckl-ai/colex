import React from 'react'
import { Sidebar } from './Sidebar'
import { Inspector } from './Inspector'
import { FilePreview } from '../Preview/FilePreview'
import { useIsPreviewOpen } from '../../stores/previewStore'
import { useIsSidebarCollapsed, useIsInspectorCollapsed } from '../../stores/layoutStore'
import './Layout.css'

interface LayoutProps {
  children: React.ReactNode
}

export function Layout({ children }: LayoutProps) {
  const isPreviewOpen = useIsPreviewOpen()
  const sidebarCollapsed = useIsSidebarCollapsed()
  const inspectorCollapsed = useIsInspectorCollapsed()

  // Build CSS classes based on layout state
  const layoutClasses = [
    'layout',
    isPreviewOpen && 'preview-mode',
    sidebarCollapsed && !isPreviewOpen && 'sidebar-collapsed',
    inspectorCollapsed && 'inspector-collapsed'
  ].filter(Boolean).join(' ')

  return (
    <div className={layoutClasses}>
      <Sidebar />
      <main className="main-panel">
        <div className="main-content">
          {children}
        </div>
      </main>
      {isPreviewOpen && <FilePreview />}
      <Inspector />
    </div>
  )
}
