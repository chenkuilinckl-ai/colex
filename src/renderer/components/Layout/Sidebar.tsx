import React, { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSessionStore } from '../../stores/sessionStore'
import { useLayoutStore } from '../../stores/layoutStore'
import { Icon } from '../common/Icon'
import { CollapseButton } from '../common/CollapseButton'
import { ProfileMenu } from './ProfileMenu'
import { formatRelativeTime } from '../../utils/timeFormat'
import './Sidebar.css'

export function Sidebar() {
  const navigate = useNavigate()
  const { sessions, currentSession, selectSession, deleteSession } = useSessionStore()
  const { sidebarCollapsed, toggleSidebar } = useLayoutStore()
  const [hoveredSession, setHoveredSession] = useState<string | null>(null)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [recentsCollapsed, setRecentsCollapsed] = useState(false)
  const userSectionRef = useRef<HTMLDivElement>(null)

  // Load recents collapsed state from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('sidebar-recents-collapsed')
    if (saved !== null) {
      setRecentsCollapsed(JSON.parse(saved))
    }
  }, [])

  // Save recents collapsed state to localStorage
  useEffect(() => {
    localStorage.setItem('sidebar-recents-collapsed', JSON.stringify(recentsCollapsed))
  }, [recentsCollapsed])

  const handleNewTask = async () => {
    navigate('/')
  }

  const handleSelectSession = (sessionId: string) => {
    selectSession(sessionId)
    navigate(`/workspace/${sessionId}`)
  }

  const toggleRecents = () => {
    setRecentsCollapsed(!recentsCollapsed)
  }

  return (
    <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
      {/* 展开状态显示收起按钮 */}
      {!sidebarCollapsed && (
        <CollapseButton
          collapsed={sidebarCollapsed}
          onToggle={toggleSidebar}
          position="left"
        />
      )}

      {/* 收起状态显示 logo 作为展开按钮 */}
      {sidebarCollapsed && (
        <button className="sidebar-expand-btn" onClick={toggleSidebar} title="展开侧边栏">
          <img src="../../assets/wiselaw-logo.png" alt="WiseLaw" className="expand-logo" />
        </button>
      )}

      <div className="sidebar-header">
        <img src="../../assets/wiselaw-logo.png" alt="WiseLaw" className="logo-image" />
      </div>

      <div className="new-task-divider">
        <button className="new-task-btn" onClick={handleNewTask}>
          <Icon name="add" size={18} />
          <span>New task</span>
        </button>
      </div>

      <div className="sidebar-section">
        <button className="section-title" onClick={toggleRecents}>
          <Icon name={recentsCollapsed ? 'chevron_right' : 'expand_more'} size={16} />
          <span>Recents</span>
        </button>
        <div className={`task-list ${recentsCollapsed ? 'collapsed' : ''}`}>
          {sessions.length === 0 ? (
            <p className="empty-hint">No recent tasks</p>
          ) : (
            sessions.slice(0, 10).map((session) => (
              <div
                key={session.id}
                className={`task-item ${currentSession?.id === session.id ? 'active' : ''}`}
                onMouseEnter={() => setHoveredSession(session.id)}
                onMouseLeave={() => setHoveredSession(null)}
              >
                <button
                  className="task-item-content"
                  onClick={() => handleSelectSession(session.id)}
                >
                  <Icon name="chat_bubble" size={16} />
                  <div className="task-info">
                    <span className="task-title">{session.title || 'Untitled'}</span>
                    <span className="task-time">{formatRelativeTime(session.updated_at)}</span>
                  </div>
                  {session.status === 'running' && <span className="status-indicator running" />}
                </button>
                {hoveredSession === session.id && (
                  <button
                    className="task-delete-btn"
                    onClick={(e) => {
                      e.stopPropagation()
                      deleteSession(session.id)
                      if (currentSession?.id === session.id) {
                        navigate('/')
                      }
                    }}
                    title="Delete task"
                  >
                    <Icon name="delete" size={18} />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <div className="sidebar-footer">
        <p className="local-hint">Tasks run locally and aren't synced across devices</p>

        <div
          ref={userSectionRef}
          className={`user-section ${profileMenuOpen ? 'active' : ''}`}
          onClick={() => setProfileMenuOpen(!profileMenuOpen)}
        >
          <div className="user-avatar">
            <Icon name="person" size={18} />
          </div>
          <div className="user-info">
            <span className="user-name">User</span>
            <span className="user-plan">Pro plan</span>
          </div>
          <Icon
            name={profileMenuOpen ? 'expand_less' : 'expand_more'}
            size={18}
            className="user-chevron"
          />
        </div>
      </div>

      <ProfileMenu
        isOpen={profileMenuOpen}
        onClose={() => setProfileMenuOpen(false)}
        anchorEl={userSectionRef.current}
      />
    </aside>
  )
}