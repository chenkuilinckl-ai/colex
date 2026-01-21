import React, { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../common/Icon'
import { useConnectorStore } from '../../stores/connectorStore'
import { MCP_PRESETS } from '@shared/types/mcp'
import './Connectors.css'

// 获取 MCP 类型对应的图标
function getMCPIcon(type: string): string {
  const preset = MCP_PRESETS[type as keyof typeof MCP_PRESETS]
  return preset?.icon || 'extension'
}

// 获取状态对应的颜色类名
function getStatusClass(status: string): string {
  switch (status) {
    case 'running':
    case 'connected':
      return 'status-running'
    case 'starting':
      return 'status-starting'
    case 'error':
      return 'status-error'
    default:
      return 'status-stopped'
  }
}

export function Connectors() {
  const navigate = useNavigate()
  const { servers, isLoading, loadServers, toggleServer } = useConnectorStore()

  useEffect(() => {
    loadServers()
  }, [loadServers])

  const handleToggle = async (serverId: string, currentEnabled: boolean) => {
    await toggleServer(serverId, !currentEnabled)
  }

  // 只显示前 3 个服务器
  const displayServers = servers.slice(0, 3)

  if (isLoading && servers.length === 0) {
    return (
      <div className="connectors-list">
        <div className="connector-loading">Loading...</div>
      </div>
    )
  }

  return (
    <div className="connectors-list">
      {displayServers.length === 0 ? (
        <div className="connector-empty">
          <span>No connectors configured</span>
        </div>
      ) : (
        displayServers.map((server) => (
          <div
            key={server.id}
            className={`connector-item ${server.runtime.status === 'connected' ? 'connected' : ''}`}
          >
            <div className="connector-icon">
              <Icon name={getMCPIcon(server.type)} size={16} />
            </div>
            <span className="connector-name">{server.name}</span>
            <div className={`connector-status ${getStatusClass(server.runtime.status)}`} />
            <button
              className="connector-toggle-btn"
              onClick={() => handleToggle(server.id, server.enabled)}
              title={server.enabled ? 'Disable' : 'Enable'}
            >
              <Icon name={server.enabled ? 'toggle_on' : 'toggle_off'} size={20} />
            </button>
          </div>
        ))
      )}

      <button className="see-all-btn" onClick={() => navigate('/connectors')}>
        <span>Manage connectors</span>
        <Icon name="arrow_forward" size={14} />
      </button>
    </div>
  )
}
