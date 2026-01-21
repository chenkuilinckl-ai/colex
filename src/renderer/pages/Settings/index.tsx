import React, { useState, useEffect } from 'react'
import { Icon } from '../../components/common/Icon'
import { useDockerStore, type Provider } from '../../stores/dockerStore'
import './Settings.css'

type SettingsTab = 'connection' | 'providers' | 'models' | 'appearance' | 'privacy'

// Map our provider IDs to OpenCode provider IDs
const PROVIDER_MAP: Record<string, { opencodeId: string; name: string; icon: string; docsUrl: string }> = {
  google: {
    opencodeId: 'google',
    name: 'Google AI (Gemini)',
    icon: 'psychology',
    docsUrl: 'https://ai.google.dev/'
  },
  openai: {
    opencodeId: 'openai',
    name: 'OpenAI',
    icon: 'smart_toy',
    docsUrl: 'https://platform.openai.com/api-keys'
  },
  anthropic: {
    opencodeId: 'anthropic',
    name: 'Anthropic (Claude)',
    icon: 'auto_awesome',
    docsUrl: 'https://console.anthropic.com/settings/keys'
  },
  'openai-compatible': {
    opencodeId: 'openai-compatible',
    name: 'OpenAI 兼容接口',
    icon: 'api',
    docsUrl: ''
  }
}

export function Settings() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('connection')
  const [apiKeys, setApiKeys] = useState<Record<string, string>>({})
  const [baseUrls, setBaseUrls] = useState<Record<string, string>>({})
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({})
  const [saving, setSaving] = useState<string | null>(null)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [connecting, setConnecting] = useState(false)
  const [loadingProviders, setLoadingProviders] = useState(false)

  // Use shared Docker store state
  const {
    dockerStatus,
    startContainer,
    stopContainer,
    checkDocker,
    workspacePath,
    setWorkspacePath,
    providers: remoteProviders,
    defaultModels,
    serviceReady,
    checkServiceStatus,
    loadProviders
  } = useDockerStore()

  // Load saved API keys and check Docker on mount
  useEffect(() => {
    loadApiKeys()
    checkDocker()
    // Set default workspace path if not already set
    if (!workspacePath) {
      window.electronAPI.app.getPath('documents').then(path => {
        setWorkspacePath(path)
      })
    }
  }, [])

  // Check service status when Docker status changes
  useEffect(() => {
    if (dockerStatus === 'running') {
      checkServiceStatus()
    }
  }, [dockerStatus])

  const loadApiKeys = async () => {
    try {
      const keys = await window.electronAPI.config.getApiKeys()
      setApiKeys(keys.apiKeys || {})
      setBaseUrls(keys.baseUrls || {})
    } catch (error) {
      console.error('Failed to load API keys:', error)
    }
  }

  // loadProvidersFromServer - calls loadProviders from store
  const reloadProviders = async () => {
    setLoadingProviders(true)
    try {
      await loadProviders()
    } catch (error) {
      console.error('Failed to load providers:', error)
    } finally {
      setLoadingProviders(false)
    }
  }

  const handleSelectWorkspace = async () => {
    const path = await window.electronAPI.file.selectFolder()
    if (path) {
      setWorkspacePath(path)
    }
  }

  const handleStartService = async () => {
    if (!workspacePath) {
      setMessage({ type: 'error', text: '请先选择工作目录' })
      return
    }

    setConnecting(true)
    setMessage(null)

    try {
      const success = await startContainer(workspacePath)
      if (success) {
        setMessage({ type: 'success', text: 'OpenCode 服务启动成功' })
        // Wait a bit for service to be ready
        setTimeout(checkServiceStatus, 2000)
      } else {
        setMessage({ type: 'error', text: '启动失败，请检查 Docker 是否运行' })
      }
    } catch (error) {
      setMessage({ type: 'error', text: '启动失败: ' + String(error) })
    } finally {
      setConnecting(false)
    }
  }

  const handleStopService = async () => {
    try {
      await stopContainer()
      setMessage({ type: 'success', text: 'OpenCode 服务已停止' })
    } catch (error) {
      setMessage({ type: 'error', text: '停止失败: ' + String(error) })
    }
  }

  // Save API key to both local storage and OpenCode server
  const handleSaveApiKey = async (providerId: string) => {
    const apiKey = apiKeys[providerId]
    if (!apiKey) {
      setMessage({ type: 'error', text: '请输入 API Key' })
      return
    }

    setSaving(providerId)
    setMessage(null)

    try {
      // Save to local storage first
      await window.electronAPI.config.saveApiKeys({ apiKeys, baseUrls })

      // If service is ready, also set in OpenCode
      if (serviceReady) {
        await window.electronAPI.config.setAuth({
          providerId: PROVIDER_MAP[providerId]?.opencodeId || providerId,
          apiKey,
          baseUrl: baseUrls[providerId]
        })
        // Reload providers to see updated status
        await reloadProviders()
        setMessage({ type: 'success', text: `${PROVIDER_MAP[providerId]?.name || providerId} 配置已保存并同步` })
      } else {
        setMessage({ type: 'success', text: `${PROVIDER_MAP[providerId]?.name || providerId} 配置已保存到本地` })
      }
    } catch (error) {
      setMessage({ type: 'error', text: '保存失败: ' + String(error) })
    } finally {
      setSaving(null)
    }
  }

  const tabs = [
    { id: 'connection', label: '连接', icon: 'cable' },
    { id: 'providers', label: 'API 配置', icon: 'key' },
    { id: 'models', label: '模型列表', icon: 'view_list' },
    { id: 'appearance', label: '外观', icon: 'palette' },
    { id: 'privacy', label: '隐私', icon: 'shield' }
  ] as const

  const providerIds = Object.keys(PROVIDER_MAP)

  return (
    <div className="settings-page">
      <div className="settings-sidebar">
        <h2>设置</h2>
        <nav className="settings-nav">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={`nav-item ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon name={tab.icon} size={18} />
              <span>{tab.label}</span>
              {tab.id === 'connection' && (
                <span className={`status-dot ${serviceReady ? 'running' : ''}`} />
              )}
            </button>
          ))}
        </nav>
      </div>

      <div className="settings-content">
        {/* Connection Tab */}
        {activeTab === 'connection' && (
          <div className="settings-section">
            <h3>OpenCode 服务连接</h3>
            <p className="section-description">
              Legalwork 通过 Docker 容器运行 OpenCode 服务。请先启动服务以使用 AI 功能。
            </p>

            {message && (
              <div className={`message ${message.type}`}>
                <Icon name={message.type === 'success' ? 'check_circle' : 'error'} size={16} />
                {message.text}
              </div>
            )}

            {/* Connection Status Card */}
            <div className="connection-card">
              <div className="connection-header">
                <div className={`connection-indicator ${serviceReady ? 'connected' : dockerStatus === 'running' ? 'connecting' : 'disconnected'}`}>
                  <Icon
                    name={serviceReady ? 'cloud_done' : dockerStatus === 'running' ? 'cloud_sync' : 'cloud_off'}
                    size={32}
                  />
                </div>
                <div className="connection-info">
                  <h4>
                    {serviceReady
                      ? 'OpenCode 服务已连接'
                      : dockerStatus === 'running'
                        ? '正在连接...'
                        : 'OpenCode 服务未启动'}
                  </h4>
                  <p>
                    {serviceReady
                      ? `已加载 ${remoteProviders.length} 个服务商`
                      : dockerStatus === 'not_available'
                        ? 'Docker 未安装或未运行'
                        : '点击下方按钮启动服务'}
                  </p>
                </div>
              </div>

              {/* Workspace Selection */}
              <div className="workspace-section">
                <label>工作目录</label>
                <div className="workspace-input">
                  <input
                    type="text"
                    value={workspacePath || ''}
                    readOnly
                    placeholder="选择工作目录..."
                  />
                  <button className="btn-secondary" onClick={handleSelectWorkspace}>
                    <Icon name="folder_open" size={16} />
                    选择
                  </button>
                </div>
              </div>

              {/* Control Buttons */}
              <div className="connection-controls">
                {dockerStatus === 'running' ? (
                  <>
                    <button
                      className="btn-secondary"
                      onClick={handleStopService}
                    >
                      <Icon name="stop" size={16} />
                      停止服务
                    </button>
                    <button
                      className="btn-primary"
                      onClick={checkServiceStatus}
                      disabled={loadingProviders}
                    >
                      <Icon name="refresh" size={16} className={loadingProviders ? 'spinning' : ''} />
                      刷新状态
                    </button>
                  </>
                ) : (
                  <button
                    className="btn-primary"
                    onClick={handleStartService}
                    disabled={connecting || !workspacePath || dockerStatus === 'not_available'}
                  >
                    {connecting ? (
                      <>
                        <span className="spinner" />
                        启动中...
                      </>
                    ) : (
                      <>
                        <Icon name="play_arrow" size={16} />
                        启动 OpenCode 服务
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Docker Status */}
            <div className="docker-status">
              <Icon name="inventory_2" size={16} />
              <span>Docker 状态: </span>
              <span className={`status-label ${dockerStatus === 'not_available' ? 'error' : ''}`}>
                {dockerStatus === 'running' ? '容器运行中' :
                 dockerStatus === 'stopped' ? '已就绪' :
                 dockerStatus === 'starting' ? '启动中...' :
                 '未安装或未运行'}
              </span>
            </div>
          </div>
        )}

        {/* Providers Tab */}
        {activeTab === 'providers' && (
          <div className="settings-section">
            <h3>AI 服务商配置</h3>

            {/* Service Status Banner */}
            <div className={`service-status ${serviceReady ? 'ready' : 'offline'}`}>
              <Icon name={serviceReady ? 'cloud_done' : 'cloud_off'} size={18} />
              <span>
                {serviceReady
                  ? 'OpenCode 服务已连接 - 配置将实时同步'
                  : '服务未连接 - 配置仅保存到本地，启动服务后会自动应用'}
              </span>
            </div>

            {message && (
              <div className={`message ${message.type}`}>
                <Icon name={message.type === 'success' ? 'check_circle' : 'error'} size={16} />
                {message.text}
              </div>
            )}

            <div className="providers-list">
              {providerIds.map((providerId) => {
                const provider = PROVIDER_MAP[providerId]
                // Check if this provider is available in remote providers
                const remoteProvider = remoteProviders.find(
                  p => p.id === provider.opencodeId || p.id === providerId
                )
                const isConfigured = !!apiKeys[providerId]
                const isAvailable = !!remoteProvider

                return (
                  <div key={providerId} className={`provider-card ${isAvailable ? 'available' : ''}`}>
                    <div className="provider-header">
                      <Icon name={provider.icon} size={24} />
                      <div className="provider-info">
                        <h4>
                          {provider.name}
                          {isAvailable && (
                            <span className="available-badge">
                              <Icon name="check" size={12} />
                              可用
                            </span>
                          )}
                        </h4>
                        <p>
                          {isAvailable
                            ? `${remoteProvider?.models?.length || 0} 个模型可用`
                            : '配置 API Key 后可用'}
                        </p>
                      </div>
                      {provider.docsUrl && (
                        <a
                          href={provider.docsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="docs-link"
                        >
                          <Icon name="open_in_new" size={14} />
                          获取 Key
                        </a>
                      )}
                    </div>

                    <div className="provider-form">
                      <div className="form-group">
                        <label>API Key</label>
                        <div className="input-with-toggle">
                          <input
                            type={showKeys[providerId] ? 'text' : 'password'}
                            value={apiKeys[providerId] || ''}
                            onChange={(e) =>
                              setApiKeys({ ...apiKeys, [providerId]: e.target.value })
                            }
                            placeholder={`输入 ${provider.name} API Key`}
                          />
                          <button
                            type="button"
                            className="toggle-visibility"
                            onClick={() =>
                              setShowKeys({ ...showKeys, [providerId]: !showKeys[providerId] })
                            }
                          >
                            <Icon name={showKeys[providerId] ? 'visibility_off' : 'visibility'} size={18} />
                          </button>
                        </div>
                      </div>

                      {providerId === 'openai-compatible' && (
                        <div className="form-group">
                          <label>Base URL (可选)</label>
                          <input
                            type="text"
                            value={baseUrls[providerId] || ''}
                            onChange={(e) =>
                              setBaseUrls({ ...baseUrls, [providerId]: e.target.value })
                            }
                            placeholder="https://api.example.com/v1"
                          />
                        </div>
                      )}
                    </div>

                    <div className="provider-footer">
                      <div className="provider-status">
                        {isConfigured && (
                          <>
                            <Icon name="check_circle" size={14} className="configured" />
                            <span>已配置</span>
                          </>
                        )}
                      </div>
                      <button
                        className="btn-primary small"
                        onClick={() => handleSaveApiKey(providerId)}
                        disabled={saving === providerId || !apiKeys[providerId]}
                      >
                        {saving === providerId ? (
                          <>
                            <span className="spinner" />
                            保存中...
                          </>
                        ) : (
                          <>
                            <Icon name="save" size={14} />
                            保存
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Models Tab */}
        {activeTab === 'models' && (
          <div className="settings-section">
            <h3>可用模型</h3>

            {!serviceReady ? (
              <div className="empty-models">
                <Icon name="cloud_off" size={48} />
                <p>请先连接 OpenCode 服务</p>
                <span className="hint">前往「连接」标签页启动服务</span>
                <button
                  className="btn-primary"
                  style={{ marginTop: 16 }}
                  onClick={() => setActiveTab('connection')}
                >
                  <Icon name="cable" size={16} />
                  前往连接
                </button>
              </div>
            ) : loadingProviders ? (
              <div className="loading-models">
                <span className="spinner" />
                <p>加载模型列表中...</p>
              </div>
            ) : remoteProviders.length === 0 ? (
              <div className="empty-models">
                <Icon name="warning" size={48} />
                <p>未找到可用的服务商</p>
                <span className="hint">请在「API 配置」中添加至少一个 API Key</span>
              </div>
            ) : (
              <div className="models-grid">
                {remoteProviders.map((provider) => (
                  <div key={provider.id} className="model-provider-card">
                    <div className="model-provider-header">
                      <h4>{provider.name || provider.id}</h4>
                      <span className="model-count">{provider.models?.length || 0} 个模型</span>
                    </div>
                    <div className="model-list">
                      {provider.models?.map((model) => (
                        <div
                          key={model.id}
                          className={`model-item ${defaultModels[provider.id] === model.id ? 'default' : ''}`}
                        >
                          <div className="model-name">
                            <span>{model.name || model.id}</span>
                            {defaultModels[provider.id] === model.id && (
                              <span className="default-badge">默认</span>
                            )}
                          </div>
                          <div className="model-meta">
                            {model.context && <span>上下文: {(model.context / 1000).toFixed(0)}K</span>}
                            {model.reasoning && <span className="tag">推理</span>}
                            {model.attachment && <span className="tag">附件</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'privacy' && (
          <div className="settings-section">
            <h3>Privacy & Data</h3>
            <p className="section-description">
              Manage your data and privacy preferences. All data is stored locally on your device.
            </p>

            <div className="setting-group">
              <div className="setting-group-header">
                <div className="group-icon">
                  <Icon name="storage" size={20} />
                </div>
                <div className="group-text">
                  <h4>Data Storage</h4>
                  <p>Configure how your data is stored and managed</p>
                </div>
              </div>
              <div className="setting-group-content">
                <div className="setting-item">
                  <div className="setting-item-content">
                    <Icon name="history" size={18} className="setting-icon" />
                    <div className="setting-text">
                      <span className="setting-title">Store conversation history</span>
                      <span className="setting-description">Keep a local copy of your conversations</span>
                    </div>
                  </div>
                  <div className="setting-action">
                    <label className="toggle-switch">
                      <input type="checkbox" defaultChecked />
                      <span className="toggle-slider" />
                    </label>
                  </div>
                </div>

                <div className="setting-item">
                  <div className="setting-item-content">
                    <Icon name="insights" size={18} className="setting-icon" />
                    <div className="setting-text">
                      <span className="setting-title">Usage analytics</span>
                      <span className="setting-description">Help improve Legalwork by sharing anonymous usage data</span>
                    </div>
                  </div>
                  <div className="setting-action">
                    <label className="toggle-switch">
                      <input type="checkbox" />
                      <span className="toggle-slider" />
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div className="setting-group danger">
              <div className="setting-group-header">
                <div className="group-icon danger">
                  <Icon name="warning" size={20} />
                </div>
                <div className="group-text">
                  <h4>Data Management</h4>
                  <p>Clear your local data. These actions cannot be undone.</p>
                </div>
              </div>
              <div className="setting-group-content">
                <div className="setting-item">
                  <div className="setting-item-content">
                    <Icon name="chat" size={18} className="setting-icon" />
                    <div className="setting-text">
                      <span className="setting-title">Conversation history</span>
                      <span className="setting-description">Clear all stored conversations</span>
                    </div>
                  </div>
                  <div className="setting-action">
                    <button className="btn-outline danger">
                      Clear
                    </button>
                  </div>
                </div>

                <div className="setting-item">
                  <div className="setting-item-content">
                    <Icon name="auto_awesome" size={18} className="setting-icon" />
                    <div className="setting-text">
                      <span className="setting-title">Custom skills</span>
                      <span className="setting-description">Export or delete your custom skills</span>
                    </div>
                  </div>
                  <div className="setting-action">
                    <button className="btn-outline">
                      Export
                    </button>
                    <button className="btn-outline danger">
                      Delete
                    </button>
                  </div>
                </div>

                <div className="setting-item">
                  <div className="setting-item-content">
                    <Icon name="delete_forever" size={18} className="setting-icon danger" />
                    <div className="setting-text">
                      <span className="setting-title">All local data</span>
                      <span className="setting-description">Delete all data including conversations, skills, and settings</span>
                    </div>
                  </div>
                  <div className="setting-action">
                    <button className="btn-danger">
                      <Icon name="delete_forever" size={14} />
                      Delete All
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'appearance' && (
          <div className="settings-section">
            <h3>Appearance</h3>
            <p className="section-description">
              Customize the look and feel of Legalwork.
            </p>

            <div className="setting-group">
              <div className="setting-group-header">
                <div className="group-icon">
                  <Icon name="palette" size={20} />
                </div>
                <div className="group-text">
                  <h4>Theme</h4>
                  <p>Choose your preferred color scheme</p>
                </div>
              </div>
              <div className="setting-group-content">
                <div className="theme-selector">
                  <button className="theme-option active">
                    <div className="theme-preview light">
                      <div className="preview-sidebar" />
                      <div className="preview-content">
                        <div className="preview-line" />
                        <div className="preview-line short" />
                      </div>
                    </div>
                    <span>Light</span>
                  </button>
                  <button className="theme-option">
                    <div className="theme-preview dark">
                      <div className="preview-sidebar" />
                      <div className="preview-content">
                        <div className="preview-line" />
                        <div className="preview-line short" />
                      </div>
                    </div>
                    <span>Dark</span>
                  </button>
                  <button className="theme-option">
                    <div className="theme-preview system">
                      <div className="preview-sidebar" />
                      <div className="preview-content">
                        <div className="preview-line" />
                        <div className="preview-line short" />
                      </div>
                    </div>
                    <span>System</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="setting-group">
              <div className="setting-group-header">
                <div className="group-icon">
                  <Icon name="text_fields" size={20} />
                </div>
                <div className="group-text">
                  <h4>Text</h4>
                  <p>Adjust text display settings</p>
                </div>
              </div>
              <div className="setting-group-content">
                <div className="setting-item">
                  <div className="setting-item-content">
                    <Icon name="format_size" size={18} className="setting-icon" />
                    <div className="setting-text">
                      <span className="setting-title">Font size</span>
                      <span className="setting-description">Adjust the base font size</span>
                    </div>
                  </div>
                  <div className="setting-action">
                    <div className="font-size-controls">
                      <button className="size-btn">A-</button>
                      <span className="size-value">14px</span>
                      <button className="size-btn">A+</button>
                    </div>
                  </div>
                </div>

                <div className="setting-item">
                  <div className="setting-item-content">
                    <Icon name="code" size={18} className="setting-icon" />
                    <div className="setting-text">
                      <span className="setting-title">Use monospace font for code</span>
                      <span className="setting-description">Display code blocks in monospace font</span>
                    </div>
                  </div>
                  <div className="setting-action">
                    <label className="toggle-switch">
                      <input type="checkbox" defaultChecked />
                      <span className="toggle-slider" />
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div className="setting-group">
              <div className="setting-group-header">
                <div className="group-icon">
                  <Icon name="animation" size={20} />
                </div>
                <div className="group-text">
                  <h4>Motion</h4>
                  <p>Animation and transition settings</p>
                </div>
              </div>
              <div className="setting-group-content">
                <div className="setting-item">
                  <div className="setting-item-content">
                    <Icon name="motion_photos_on" size={18} className="setting-icon" />
                    <div className="setting-text">
                      <span className="setting-title">Enable animations</span>
                      <span className="setting-description">Show smooth transitions and animations</span>
                    </div>
                  </div>
                  <div className="setting-action">
                    <label className="toggle-switch">
                      <input type="checkbox" defaultChecked />
                      <span className="toggle-slider" />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
