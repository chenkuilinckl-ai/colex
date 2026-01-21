import React, { useEffect, useState } from 'react'
import { Icon } from '../../components/common/Icon'
import { useConnectorStore, type MCPServerWithRuntime } from '../../stores/connectorStore'
import { useDockerStore } from '../../stores/dockerStore'
import { MCPServerCard } from './MCPServerCard'
import { AddMCPServerModal } from './AddMCPServerModal'
import './Connectors.css'

export function Connectors() {
  const {
    servers,
    isLoading,
    error,
    loadServers,
    addServer,
    updateServer,
    deleteServer,
    startServer,
    stopServer,
    restartServer,
    toggleServer,
    refreshRuntime
  } = useConnectorStore()

  const { serviceReady, dockerStatus } = useDockerStore()

  const [showAddModal, setShowAddModal] = useState(false)
  const [editingServer, setEditingServer] = useState<MCPServerWithRuntime | null>(null)

  useEffect(() => {
    // Always load servers from database (even if Docker not running)
    loadServers()
  }, [loadServers])

  useEffect(() => {
    // When Docker becomes ready, refresh runtime status
    if (serviceReady) {
      refreshRuntime()
    }
  }, [serviceReady, refreshRuntime])

  // Auto-refresh runtime status every 10 seconds when Docker is running
  useEffect(() => {
    if (!serviceReady) return

    const interval = setInterval(() => {
      refreshRuntime()
    }, 10000)

    return () => clearInterval(interval)
  }, [serviceReady, refreshRuntime])

  const handleRefresh = async () => {
    await loadServers()
    if (serviceReady) {
      await refreshRuntime()
    }
  }

  const handleAddServer = async (config: any) => {
    await addServer(config)
    setShowAddModal(false)
    setEditingServer(null)
  }

  const handleUpdateServer = async (config: any) => {
    await updateServer(config)
    setShowAddModal(false)
    setEditingServer(null)
  }

  const handleToggle = async (id: string, enabled: boolean) => {
    await toggleServer(id, enabled)
  }

  const handleStart = async (id: string) => {
    await startServer(id)
  }

  const handleStop = async (id: string) => {
    await stopServer(id)
  }

  const handleRestart = async (id: string) => {
    await restartServer(id)
  }

  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to delete this MCP server?')) {
      await deleteServer(id)
    }
  }

  const handleConfigure = (server: MCPServerWithRuntime) => {
    setEditingServer(server)
    setShowAddModal(true)
  }

  const runningCount = servers.filter((s) =>
    s.runtime.status === 'running' || s.runtime.status === 'connected'
  ).length
  const totalCount = servers.length

  // Check if service is not connected
  const isServiceDisconnected = !serviceReady || dockerStatus !== 'running'

  return (
    <div className="connectors-page">
      <header className="connectors-header">
        <div className="header-content">
          <h1>MCP Servers</h1>
          <p>Configure MCP servers to extend AI capabilities. Servers auto-start when Docker is running.</p>
        </div>
        <div className="header-actions">
          {/* Service status indicator */}
          {isServiceDisconnected ? (
            <div className="connection-status disconnected">
              <Icon name="cloud_off" size={14} />
              <span className="status-label">Docker not running</span>
            </div>
          ) : (
            <div className="connection-status">
              <span className="status-count">{runningCount}/{totalCount}</span>
              <span className="status-label">running</span>
            </div>
          )}
          <button
            className="btn-secondary"
            onClick={handleRefresh}
            disabled={isLoading}
          >
            <Icon name="refresh" size={16} />
            <span>Refresh</span>
          </button>
          <button
            className="btn-primary"
            onClick={() => {
              setEditingServer(null)
              setShowAddModal(true)
            }}
          >
            <Icon name="add" size={16} />
            <span>Add Server</span>
          </button>
        </div>
      </header>

      {error && (
        <div className="error-banner">
          <Icon name="error" size={16} />
          <span>{error}</span>
        </div>
      )}

      {isLoading && servers.length === 0 ? (
        <div className="loading-state">
          <div className="spinner" />
          <span>Loading MCP servers...</span>
        </div>
      ) : servers.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Icon name="extension" size={48} />
          </div>
          <h3>No MCP servers configured</h3>
          <p>Add an MCP server to extend Legalwork's capabilities with external tools and data sources.</p>
          <button
            className="btn-primary"
            onClick={() => setShowAddModal(true)}
          >
            <Icon name="add" size={16} />
            <span>Add MCP Server</span>
          </button>
        </div>
      ) : (
        <div className="connectors-grid">
          {servers.map((server) => (
            <MCPServerCard
              key={server.id}
              server={server}
              dockerReady={serviceReady}
              onToggle={handleToggle}
              onStart={handleStart}
              onStop={handleStop}
              onRestart={handleRestart}
              onConfigure={handleConfigure}
              onDelete={handleDelete}
            />
          ))}

          {/* Add new card */}
          <button
            className="connector-card add-card"
            onClick={() => {
              setEditingServer(null)
              setShowAddModal(true)
            }}
          >
            <div className="add-card-content">
              <Icon name="add_circle" size={32} />
              <span>Add MCP Server</span>
            </div>
          </button>
        </div>
      )}

      {showAddModal && (
        <AddMCPServerModal
          server={editingServer}
          onClose={() => {
            setShowAddModal(false)
            setEditingServer(null)
          }}
          onSave={editingServer ? handleUpdateServer : handleAddServer}
        />
      )}
    </div>
  )
}
