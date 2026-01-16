import React from 'react'
import { Sidebar } from './Sidebar'
import { Inspector } from './Inspector'
import './Layout.css'

interface LayoutProps {
  children: React.ReactNode
}

export function Layout({ children }: LayoutProps) {
  return (
    <div className="layout">
      <Sidebar />
      <main className="main-panel">{children}</main>
      <Inspector />
    </div>
  )
}
