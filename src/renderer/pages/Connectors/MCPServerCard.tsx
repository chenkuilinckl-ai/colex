import React from 'react'
import { Icon } from '../../components/common/Icon'
import type { MCPServerWithRuntime } from '../../stores/connectorStore'
import { MCP_PRESETS } from '@shared/types/mcp'

interface MCPServerCardProps {
  server: MCPServerWithRuntime
  dockerReady: boolean
  onToggle: (id: string, enabled: boolean) => void
  onStart: (id: string) => void
  onStop: (id: string) => void
  onRestart: (id: string) => void
  onConfigure: (server: MCPServerWithRuntime) => void
  onDelete: (id: string) => void
}

export function MCPServerCard({
  server,
  dockerReady,
  onToggle,
  onStart,
  onStop,
  onRestart,
  onConfigure,
  onDelete
}: MCPServerCardProps) {
  const statusConfig = {
    stopped: { color: 'var(--text-muted)', label: 'Stopped', icon: 'stop_circle' },
    starting: { color: 'var(--warning-color)', label: 'Starting...', icon: 'pending' },
    running: { color: 'var(--success-color)', label: 'Running', icon: 'play_circle' },
    connected: { color: 'var(--success-color)', label: 'Connected', icon: 'check_circle' },
    error: { color: 'var(--error-color)', label: 'Error', icon: 'error' }
  }

  const status = statusConfig[server.runtime.status] || statusConfig.stopped

  // Get preset info if available
  const preset = MCP_PRESETS[server.type]
  const icon = preset?.icon || (server.runMode === 'remote' ? 'cloud' : 'terminal')

  const isRunning = server.runtime.status === 'running' || server.runtime.status === 'connected'
  const isStarting = server.runtime.status === 'starting'

  return (
    <div
      className={`connector-card ${server.enabled ? 'enabled' : 'disabled'} ${server.runtime.status}`}
    >
      <div className="card-header">
        <div className="card-icon">
          <Icon name={icon} size={22} />
        </div>
        <div className="card-toggle">
          <label className="toggle-switch">
            <input
              type="checkbox"
              checked={server.enabled}
              onChange={(e) => onToggle(server.id, e.target.checked)}
            />
            <span className="toggle-slider" />
          </label>
        </div>
      </div>

      <div className="card-body">
        <h3>{server.name}</h3>

        {/* Status indicator */}
        <div className="connector-status">
          <span
            className={`status-dot ${isStarting ? 'pulsing' : ''}`}
            style={{ backgroundColor: status.color }}
          />
          <span>{status.label}</span>
          {server.runtime.connectedToOpenCode && (
            <span className="connected-badge">
              <Icon name="link" size={12} />
            </span>
          )}
        </div>

        {/* Error message */}
        {server.runtime.status === 'error' && server.runtime.lastError && (
          <div className="error-message">
            <Icon name="warning" size={14} />
            <span>{server.runtime.lastError}</span>
          </div>
        )}

        {/* Configuration details */}
        <div className="connector-config">
          {/* Type badge */}
          <div className="config-item type-badge">
            <span className={`badge ${server.runMode}`}>
              {server.runMode === 'remote' ? 'Remote' : 'Local'}
            </span>
            {preset && (
              <span className="badge preset">{preset.name}</span>
            )}
          </div>

          {/* Port or URL info */}
          {server.runMode === 'remote' ? (
            <div className="config-item">
              <Icon name="link" size={14} />
              <span className="config-value">{server.remoteUrl || 'No URL'}</span>
            </div>
          ) : (
            <>
              {server.runtime.port && (
                <div className="config-item">
                  <Icon name="router" size={14} />
                  <span className="config-value">Port {server.runtime.port}</span>
                </div>
              )}
              {server.command && (
                <div className="config-item">
                  <Icon name="code" size={14} />
                  <span className="config-value command">
                    {server.command.slice(0, 3).join(' ')}
                    {server.command.length > 3 && '...'}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="card-actions">
        {/* Control buttons - only show when Docker is ready */}
        {dockerReady && server.enabled && (
          <div className="control-actions">
            {isRunning ? (
              <>
                <button
                  className="action-btn control"
                  onClick={() => onRestart(server.id)}
                  title="Restart"
                  disabled={isStarting}
                >
                  <Icon name="refresh" size={16} />
                </button>
                <button
                  className="action-btn control"
                  onClick={() => onStop(server.id)}
                  title="Stop"
                  disabled={isStarting}
                >
                  <Icon name="stop" size={16} />
                </button>
              </>
            ) : (
              <button
                className="action-btn control start"
                onClick={() => onStart(server.id)}
                title="Start"
                disabled={isStarting}
              >
                <Icon name="play_arrow" size={16} />
              </button>
            )}
          </div>
        )}

        {/* Config and Delete buttons */}
        <button
          className="action-btn"
          onClick={() => onConfigure(server)}
          title="Configure"
        >
          <Icon name="settings" size={16} />
        </button>
        <button
          className="action-btn danger"
          onClick={() => onDelete(server.id)}
          title="Delete"
        >
          <Icon name="delete" size={16} />
        </button>
      </div>
    </div>
  )
}
