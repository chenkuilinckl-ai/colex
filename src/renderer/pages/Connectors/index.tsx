import React from 'react'
import { Plus, Globe, Database, FileSearch, Settings } from 'lucide-react'
import './Connectors.css'

export function Connectors() {
  return (
    <div className="connectors-page">
      <div className="page-header">
        <h1>Connectors</h1>
        <p>Connect external services and tools to enhance Legal Cowork's capabilities.</p>
      </div>

      <div className="connectors-grid">
        <div className="connector-card">
          <div className="card-icon">
            <Database size={24} />
          </div>
          <h3>Legal Database</h3>
          <p>Connect to legal case databases for research and precedent lookup.</p>
          <button className="btn-secondary">
            <Plus size={14} />
            <span>Configure</span>
          </button>
        </div>

        <div className="connector-card">
          <div className="card-icon">
            <Globe size={24} />
          </div>
          <h3>Browser Automation</h3>
          <p>Enable web browsing capabilities for research and data collection.</p>
          <button className="btn-secondary">
            <Plus size={14} />
            <span>Configure</span>
          </button>
        </div>

        <div className="connector-card">
          <div className="card-icon">
            <FileSearch size={24} />
          </div>
          <h3>Document OCR</h3>
          <p>Extract text from scanned documents and images.</p>
          <button className="btn-secondary">
            <Plus size={14} />
            <span>Configure</span>
          </button>
        </div>

        <div className="connector-card custom">
          <div className="card-icon">
            <Settings size={24} />
          </div>
          <h3>Custom MCP Server</h3>
          <p>Add your own MCP server for custom integrations.</p>
          <button className="btn-primary">
            <Plus size={14} />
            <span>Add Server</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export { Connectors }
