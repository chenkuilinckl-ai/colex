import React, { useState, useEffect } from 'react'
import { Icon } from '../../components/common/Icon'
import type { MCPServerWithRuntime } from '../../stores/connectorStore'
import { MCP_PRESETS, type MCPPresetType, getDefaultPort, createDefaultMCPConfig } from '@shared/types/mcp'

interface AddMCPServerModalProps {
  server: MCPServerWithRuntime | null
  onClose: () => void
  onSave: (config: any) => void
}

export function AddMCPServerModal({
  server,
  onClose,
  onSave
}: AddMCPServerModalProps) {
  const [name, setName] = useState('')
  const [serverType, setServerType] = useState<MCPPresetType>('custom')
  const [runMode, setRunMode] = useState<'local' | 'remote'>('local')
  const [command, setCommand] = useState('')
  const [args, setArgs] = useState('')
  const [port, setPort] = useState<number | undefined>()
  const [remoteUrl, setRemoteUrl] = useState('')
  const [envVars, setEnvVars] = useState<Array<{ key: string; value: string }>>([])
  const [autoStart, setAutoStart] = useState(true)

  const isEditing = !!server

  // Populate form when editing
  useEffect(() => {
    if (server) {
      setName(server.name)
      setServerType(server.type)
      setRunMode(server.runMode)
      setCommand(server.command?.join(' ') || '')
      setArgs(server.args?.join(' ') || '')
      setPort(server.assignedPort)
      setRemoteUrl(server.remoteUrl || '')
      setAutoStart(server.autoStart)

      if (server.environment) {
        setEnvVars(
          Object.entries(server.environment).map(([key, value]) => ({
            key,
            value: value as string
          }))
        )
      }
    }
  }, [server])

  // Auto-fill when preset is selected
  const handlePresetSelect = (preset: MCPPresetType) => {
    setServerType(preset)

    if (preset !== 'custom') {
      const presetInfo = MCP_PRESETS[preset]
      if (presetInfo) {
        setName(presetInfo.name)
        setCommand(presetInfo.command.join(' '))
        setArgs(presetInfo.defaultArgs.join(' '))
        setPort(getDefaultPort(preset))
        setRunMode('local')
      }
    } else {
      // Reset for custom
      if (!isEditing) {
        setName('')
        setCommand('')
        setArgs('')
        setPort(undefined)
      }
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    const config: any = {
      id: server?.id || crypto.randomUUID(),
      name,
      type: serverType,
      runMode,
      enabled: true,
      autoStart
    }

    if (runMode === 'remote') {
      config.remoteUrl = remoteUrl
      if (envVars.length > 0) {
        config.remoteHeaders = Object.fromEntries(
          envVars.filter((v) => v.key).map((v) => [v.key, v.value])
        )
      }
    } else {
      config.command = command.split(' ').filter(Boolean)
      if (args.trim()) {
        config.args = args.split(' ').filter(Boolean)
      }
      config.assignedPort = port
      if (envVars.length > 0) {
        config.environment = Object.fromEntries(
          envVars.filter((v) => v.key).map((v) => [v.key, v.value])
        )
      }
    }

    onSave(config)
  }

  const addEnvVar = () => {
    setEnvVars([...envVars, { key: '', value: '' }])
  }

  const removeEnvVar = (index: number) => {
    setEnvVars(envVars.filter((_, i) => i !== index))
  }

  const updateEnvVar = (index: number, field: 'key' | 'value', value: string) => {
    setEnvVars(
      envVars.map((v, i) => (i === index ? { ...v, [field]: value } : v))
    )
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content large" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{isEditing ? 'Edit MCP Server' : 'Add MCP Server'}</h2>
          <button className="close-btn" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {/* Preset selector (only show when adding) */}
          {!isEditing && (
            <div className="form-group">
              <label>Server Template</label>
              <div className="preset-grid">
                {Object.entries(MCP_PRESETS).map(([key, preset]) => (
                  <button
                    key={key}
                    type="button"
                    className={`preset-card ${serverType === key ? 'selected' : ''}`}
                    onClick={() => handlePresetSelect(key as MCPPresetType)}
                  >
                    <Icon name={preset.icon} size={24} />
                    <span className="preset-name">{preset.name}</span>
                    <span className="preset-desc">{preset.description}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="name">Name</label>
              <input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Playwright"
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="port">Port</label>
              <input
                id="port"
                type="number"
                value={port || ''}
                onChange={(e) => setPort(e.target.value ? parseInt(e.target.value) : undefined)}
                placeholder="e.g., 3100"
                disabled={runMode === 'remote'}
              />
            </div>
          </div>

          <div className="form-group">
            <label>Run Mode</label>
            <div className="radio-group">
              <label className={`radio-option ${runMode === 'local' ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="runMode"
                  value="local"
                  checked={runMode === 'local'}
                  onChange={() => setRunMode('local')}
                />
                <Icon name="terminal" size={18} />
                <div className="radio-text">
                  <span>Local Process</span>
                  <span className="radio-hint">Run on host machine</span>
                </div>
              </label>
              <label className={`radio-option ${runMode === 'remote' ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="runMode"
                  value="remote"
                  checked={runMode === 'remote'}
                  onChange={() => setRunMode('remote')}
                />
                <Icon name="cloud" size={18} />
                <div className="radio-text">
                  <span>Remote Server</span>
                  <span className="radio-hint">Connect via URL</span>
                </div>
              </label>
            </div>
          </div>

          {runMode === 'local' ? (
            <>
              <div className="form-group">
                <label htmlFor="command">Command</label>
                <input
                  id="command"
                  type="text"
                  value={command}
                  onChange={(e) => setCommand(e.target.value)}
                  placeholder="e.g., npx -y @playwright/mcp@latest"
                  required
                />
                <span className="form-hint">
                  Base command to start the MCP server
                </span>
              </div>

              <div className="form-group">
                <label htmlFor="args">Arguments (optional)</label>
                <input
                  id="args"
                  type="text"
                  value={args}
                  onChange={(e) => setArgs(e.target.value)}
                  placeholder="e.g., --host 0.0.0.0 --allowed-hosts *"
                />
                <span className="form-hint">
                  Additional arguments passed to the command
                </span>
              </div>
            </>
          ) : (
            <div className="form-group">
              <label htmlFor="url">Server URL</label>
              <input
                id="url"
                type="url"
                value={remoteUrl}
                onChange={(e) => setRemoteUrl(e.target.value)}
                placeholder="e.g., http://192.168.1.100:3100/sse"
                required
              />
              <span className="form-hint">
                Full URL including the SSE endpoint (usually /sse or /mcp)
              </span>
            </div>
          )}

          <div className="form-group">
            <div className="env-header">
              <label>{runMode === 'remote' ? 'Headers' : 'Environment Variables'}</label>
              <button type="button" className="add-env-btn" onClick={addEnvVar}>
                <Icon name="add" size={14} />
                <span>Add</span>
              </button>
            </div>
            {envVars.length > 0 && (
              <div className="env-list">
                {envVars.map((env, index) => (
                  <div key={index} className="env-row">
                    <input
                      type="text"
                      value={env.key}
                      onChange={(e) => updateEnvVar(index, 'key', e.target.value)}
                      placeholder="KEY"
                      className="env-key"
                    />
                    <span className="env-equals">=</span>
                    <input
                      type="text"
                      value={env.value}
                      onChange={(e) => updateEnvVar(index, 'value', e.target.value)}
                      placeholder="value"
                      className="env-value"
                    />
                    <button
                      type="button"
                      className="remove-env-btn"
                      onClick={() => removeEnvVar(index)}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="form-group checkbox-group">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={autoStart}
                onChange={(e) => setAutoStart(e.target.checked)}
              />
              <span>Auto-start when Docker is running</span>
            </label>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              {isEditing ? 'Save Changes' : 'Add Server'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
