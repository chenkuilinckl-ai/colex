import React from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Plus, MessageSquare, Folder, Zap, Plug, Settings } from 'lucide-react'
import { useSessionStore } from '../../stores/sessionStore'
import './Sidebar.css'

export function Sidebar() {
  const navigate = useNavigate()
  const location = useLocation()
  const { sessions, currentSession, createSession, selectSession } = useSessionStore()

  const handleNewTask = async () => {
    navigate('/')
  }

  const handleSelectSession = (sessionId: string) => {
    selectSession(sessionId)
    navigate(`/workspace/${sessionId}`)
  }

  const navItems = [
    { path: '/skills', icon: Zap, label: 'Skills' },
    { path: '/connectors', icon: Plug, label: 'Connectors' },
    { path: '/settings', icon: Settings, label: 'Settings' }
  ]

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="mode-tabs">
          <button className="mode-tab active">Cowork</button>
        </div>
      </div>

      <button className="new-task-btn" onClick={handleNewTask}>
        <Plus size={16} />
        <span>New task</span>
      </button>

      <div className="sidebar-section">
        <h3 className="section-title">Recents</h3>
        <div className="task-list">
          {sessions.length === 0 ? (
            <p className="empty-hint">No recent tasks</p>
          ) : (
            sessions.slice(0, 10).map((session) => (
              <button
                key={session.id}
                className={`task-item ${currentSession?.id === session.id ? 'active' : ''}`}
                onClick={() => handleSelectSession(session.id)}
              >
                <MessageSquare size={14} />
                <span className="task-title">{session.title || 'Untitled'}</span>
                {session.status === 'running' && <span className="status-indicator running" />}
              </button>
            ))
          )}
        </div>
      </div>

      <div className="sidebar-footer">
        <p className="local-hint">Tasks run locally and aren't synced across devices</p>

        <nav className="nav-items">
          {navItems.map((item) => (
            <button
              key={item.path}
              className={`nav-item ${location.pathname === item.path ? 'active' : ''}`}
              onClick={() => navigate(item.path)}
            >
              <item.icon size={16} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="user-section">
          <div className="user-avatar">U</div>
          <div className="user-info">
            <span className="user-name">User</span>
            <span className="user-plan">Pro plan</span>
          </div>
        </div>
      </div>
    </aside>
  )
}
