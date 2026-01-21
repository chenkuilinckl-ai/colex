import React, { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useSessionStore } from '../../stores/sessionStore'
import { useDockerStore } from '../../stores/dockerStore'
import { useSkillStore } from '../../stores/skillStore'
import { Icon } from '../../components/common/Icon'
import './Home.css'

// Helper to detect if icon is an emoji or a Material Symbols name
function isEmoji(str: string): boolean {
  if (!str) return false
  const emojiRegex = /[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]|[\u{1F600}-\u{1F64F}]|[\u{1F680}-\u{1F6FF}]/u
  return emojiRegex.test(str)
}

export function Home() {
  const navigate = useNavigate()
  const [input, setInput] = useState('')
  const [showModelSelector, setShowModelSelector] = useState(false)
  const [scrollPosition, setScrollPosition] = useState(0)
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, right: 0 })
  const skillsContainerRef = useRef<HTMLDivElement>(null)
  const modelBtnRef = useRef<HTMLButtonElement>(null)

  const { createSession } = useSessionStore()
  const {
    workspacePath,
    setWorkspacePath,
    dockerStatus,
    startContainer,
    providers,
    selectedProviderId,
    selectedModelId,
    setSelectedModel,
    serviceReady
  } = useDockerStore()
  const { skills, loadSkills, matchSkill } = useSkillStore()

  // Load skills on mount
  useEffect(() => {
    loadSkills()
  }, [loadSkills])

  // Calculate dropdown position when showing
  useEffect(() => {
    if (showModelSelector && modelBtnRef.current) {
      const rect = modelBtnRef.current.getBoundingClientRect()
      setDropdownPosition({
        top: rect.bottom + 8,
        right: window.innerWidth - rect.right
      })
    }
  }, [showModelSelector])

  // Filter only active skills
  const activeSkills = skills.filter(skill => skill.status === 'active')

  // Get current selected model info
  const selectedProvider = providers.find(p => p.id === selectedProviderId)
  const selectedModel = selectedProvider?.models?.find(m => m.id === selectedModelId)
  const modelDisplayName = selectedModel?.name || selectedModelId || '选择模型'

  const handleSelectFolder = async () => {
    const path = await window.electronAPI.file.selectFolder()
    if (path) {
      setWorkspacePath(path)
    }
  }

  const handleSkillClick = (skill: typeof skills[0]) => {
    // Use first trigger keyword or skill name as prompt
    const keyword = skill.triggers?.keywords?.[0] || skill.name
    setInput(`帮我${keyword}`)
  }

  const handleSubmit = async () => {
    if (!input.trim()) return

    // Check if we need to start container
    if (dockerStatus !== 'running' && workspacePath) {
      const started = await startContainer(workspacePath)
      if (!started) {
        alert('Failed to start workspace')
        return
      }
    } else if (!workspacePath) {
      alert('请先选择工作目录')
      return
    }

    // Create session with workspace path
    const session = await createSession(input.slice(0, 50), workspacePath)

    // Check for matching skill
    const skill = matchSkill(input)
    if (skill) {
      console.log('Matched skill:', skill.name)
    }

    // Navigate to workspace
    navigate(`/workspace/${session.id}`, {
      state: { initialMessage: input, skill }
    })
  }

  const handleSelectModel = (providerId: string, modelId: string) => {
    setSelectedModel(providerId, modelId)
    setShowModelSelector(false)
  }

  // Carousel scroll handlers
  const canScrollLeft = scrollPosition > 0
  const canScrollRight = skillsContainerRef.current
    ? scrollPosition < skillsContainerRef.current.scrollWidth - skillsContainerRef.current.clientWidth
    : false

  const handleScrollLeft = () => {
    if (skillsContainerRef.current) {
      const newPosition = Math.max(0, scrollPosition - 300)
      skillsContainerRef.current.scrollTo({ left: newPosition, behavior: 'smooth' })
      setScrollPosition(newPosition)
    }
  }

  const handleScrollRight = () => {
    if (skillsContainerRef.current) {
      const maxScroll = skillsContainerRef.current.scrollWidth - skillsContainerRef.current.clientWidth
      const newPosition = Math.min(maxScroll, scrollPosition + 300)
      skillsContainerRef.current.scrollTo({ left: newPosition, behavior: 'smooth' })
      setScrollPosition(newPosition)
    }
  }

  const handleScroll = () => {
    if (skillsContainerRef.current) {
      setScrollPosition(skillsContainerRef.current.scrollLeft)
    }
  }

  // Render skill icon
  const renderSkillIcon = (icon?: string | null) => {
    if (!icon) {
      return <Icon name="description" size={18} />
    }
    if (isEmoji(icon)) {
      return <span className="skill-emoji">{icon}</span>
    }
    return <Icon name={icon} size={18} />
  }

  return (
    <div className="home">
      <div className="home-content">
        <div className="home-header">
          {/* Logo - WiseLaw 四叶旋转风车 */}
          <div className="brand-logo">
            <svg viewBox="0 0 64 64" className="logo-icon">
              <defs>
                <linearGradient id="logoGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#4f46e5" />
                  <stop offset="100%" stopColor="#6366f1" />
                </linearGradient>
              </defs>
              {/* 四叶旋转图案 - 模仿 WiseLaw logo */}
              <g fill="url(#logoGradient)">
                {/* 上叶 */}
                <path d="M32 8 C32 8 44 16 44 28 C44 28 36 28 32 28 C32 20 32 8 32 8 Z" />
                {/* 右叶 */}
                <path d="M56 32 C56 32 48 44 36 44 C36 44 36 36 36 32 C44 32 56 32 56 32 Z" />
                {/* 下叶 */}
                <path d="M32 56 C32 56 20 48 20 36 C20 36 28 36 32 36 C32 44 32 56 32 56 Z" />
                {/* 左叶 */}
                <path d="M8 32 C8 32 16 20 28 20 C28 20 28 28 28 32 C20 32 8 32 8 32 Z" />
              </g>
            </svg>
          </div>

          {/* Brand Name */}
          <h1 className="brand-name">
            <span className="brand-co">Co</span><span className="brand-lex">Lex</span>
          </h1>

          {/* Slogan - AI 协作未来 */}
          <p className="brand-slogan">CoLex · 智能法律协作平台</p>
          <p className="brand-slogan-sub">AI + 法律人，开启协作新范式</p>
        </div>

        {/* Service Status */}
        {dockerStatus === 'starting' && (
          <div className="status-banner">
            <div className="spinner" />
            <span>正在启动工作区...</span>
          </div>
        )}

        {dockerStatus === 'running' && serviceReady && (
          <div className="status-banner success">
            <Icon name="cloud_done" size={16} />
            <span>服务已就绪</span>
          </div>
        )}

        {/* Skills Carousel */}
        {activeSkills.length > 0 && (
          <div className="skills-carousel-wrapper">
            {/* Left scroll button */}
            {canScrollLeft && (
              <button className="carousel-btn left" onClick={handleScrollLeft}>
                <Icon name="chevron_left" size={20} />
              </button>
            )}

            <div
              ref={skillsContainerRef}
              className="skills-carousel"
              onScroll={handleScroll}
            >
              {activeSkills.map((skill) => (
                <button
                  key={skill.id}
                  className="skill-chip"
                  onClick={() => handleSkillClick(skill)}
                >
                  <span className="skill-chip-icon">
                    {renderSkillIcon(skill.icon)}
                  </span>
                  <span className="skill-chip-label">{skill.name}</span>
                </button>
              ))}
            </div>

            {/* Right scroll button */}
            {canScrollRight && (
              <button className="carousel-btn right" onClick={handleScrollRight}>
                <Icon name="chevron_right" size={20} />
              </button>
            )}
          </div>
        )}

        {/* Empty state when no active skills */}
        {activeSkills.length === 0 && (
          <div className="no-skills-hint">
            <Icon name="lightbulb" size={16} />
            <span>启用技能以查看快捷操作</span>
            <button className="link-btn" onClick={() => navigate('/skills')}>
              管理技能
            </button>
          </div>
        )}

        <div className="input-section">
          <textarea
            className="message-input"
            placeholder="请描述您需要处理的法律事务..."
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
              <Icon name="folder" size={18} />
              <span>{workspacePath ? workspacePath.split('/').pop() : '选择工作目录'}</span>
              <Icon name="expand_more" size={16} />
            </button>

            <div className="right-controls">
              {/* Model Selector */}
              <div className="model-selector-wrapper">
                <button
                  ref={modelBtnRef}
                  className="model-btn"
                  onClick={() => setShowModelSelector(!showModelSelector)}
                >
                  <span>{modelDisplayName}</span>
                  <Icon name="expand_more" size={16} />
                </button>
              </div>

              <button
                className="submit-btn"
                onClick={handleSubmit}
                disabled={!input.trim() || dockerStatus === 'starting'}
              >
                <span>开始处理</span>
                <Icon name="arrow_forward" size={18} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Click outside to close model selector */}
      {showModelSelector && (
        <div className="backdrop" onClick={() => setShowModelSelector(false)} />
      )}

      {/* Model dropdown portal */}
      {showModelSelector && createPortal(
        <>
          {providers.length > 0 && (
            <div
              className="model-dropdown"
              style={{
                position: 'fixed',
                top: `${dropdownPosition.top}px`,
                right: `${dropdownPosition.right}px`
              }}
            >
              {providers.map((provider) => (
                <div key={provider.id} className="model-group">
                  <div className="model-group-header">{provider.name || provider.id}</div>
                  {provider.models?.map((model) => (
                    <button
                      key={model.id}
                      className={`model-option ${selectedProviderId === provider.id && selectedModelId === model.id ? 'selected' : ''}`}
                      onClick={() => handleSelectModel(provider.id, model.id)}
                    >
                      <span>{model.name || model.id}</span>
                      {selectedProviderId === provider.id && selectedModelId === model.id && (
                        <Icon name="check" size={14} />
                      )}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}

          {providers.length === 0 && (
            <div
              className="model-dropdown empty"
              style={{
                position: 'fixed',
                top: `${dropdownPosition.top}px`,
                right: `${dropdownPosition.right}px`
              }}
            >
              <p>未连接服务或未配置 API Key</p>
              <button
                className="btn-primary small"
                onClick={() => navigate('/settings')}
              >
                前往设置
              </button>
            </div>
          )}
        </>,
        document.body
      )}
    </div>
  )
}
