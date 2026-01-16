import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Folder, ChevronDown, Sparkles } from 'lucide-react'
import { useSessionStore } from '../../stores/sessionStore'
import { useDockerStore } from '../../stores/dockerStore'
import { useSkillStore } from '../../stores/skillStore'
import './Home.css'

const quickActions = [
  { id: 'contract', label: '合同审查', icon: '📄' },
  { id: 'translate', label: '法律翻译', icon: '📜' },
  { id: 'document', label: '文书生成', icon: '📝' },
  { id: 'research', label: '判例研究', icon: '🔍' },
  { id: 'due-diligence', label: '尽职调查', icon: '📋' },
  { id: 'compliance', label: '合规检查', icon: '⚖️' }
]

export function Home() {
  const navigate = useNavigate()
  const [input, setInput] = useState('')
  const [projectPath, setProjectPath] = useState<string | null>(null)
  const [selectedModel, setSelectedModel] = useState('claude-3-5-sonnet')

  const { createSession } = useSessionStore()
  const { startContainer, dockerStatus } = useDockerStore()
  const { matchSkill } = useSkillStore()

  const handleSelectFolder = async () => {
    const path = await window.electronAPI.file.selectFolder()
    if (path) {
      setProjectPath(path)
    }
  }

  const handleQuickAction = (actionId: string) => {
    const action = quickActions.find((a) => a.id === actionId)
    if (action) {
      setInput(`帮我${action.label}`)
    }
  }

  const handleSubmit = async () => {
    if (!input.trim()) return

    // Start container if needed
    if (dockerStatus !== 'running' && projectPath) {
      const started = await startContainer(projectPath)
      if (!started) {
        alert('Failed to start workspace')
        return
      }
    }

    // Create session
    const session = await createSession(input.slice(0, 50))

    // Check for matching skill
    const skill = matchSkill(input)
    if (skill) {
      console.log('Matched skill:', skill.name)
      // TODO: Inject skill context
    }

    // Navigate to workspace
    navigate(`/workspace/${session.id}`, {
      state: { initialMessage: input, skill }
    })
  }

  return (
    <div className="home">
      <div className="home-content">
        <div className="home-header">
          <Sparkles className="header-icon" size={32} />
          <h1>Let's knock something off your list</h1>
        </div>

        {dockerStatus === 'starting' && (
          <div className="status-banner">
            <div className="spinner" />
            <span>Starting Claude's workspace...</span>
          </div>
        )}

        <div className="quick-actions">
          {quickActions.map((action) => (
            <button
              key={action.id}
              className="quick-action-btn"
              onClick={() => handleQuickAction(action.id)}
            >
              <span className="action-icon">{action.icon}</span>
              <span className="action-label">{action.label}</span>
            </button>
          ))}
        </div>

        <div className="input-section">
          <textarea
            className="message-input"
            placeholder="How can I help you today?"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSubmit()
              }
            }}
          />

          <div className="input-controls">
            <button className="folder-btn" onClick={handleSelectFolder}>
              <Folder size={16} />
              <span>{projectPath ? projectPath.split('/').pop() : 'Work in a folder'}</span>
              <ChevronDown size={14} />
            </button>

            <div className="right-controls">
              <button className="model-btn">
                <span>Claude 3.5</span>
                <ChevronDown size={14} />
              </button>

              <button
                className="submit-btn"
                onClick={handleSubmit}
                disabled={!input.trim() || dockerStatus === 'starting'}
              >
                Let's go →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export { Home }
