import React from 'react'
import { Plus, Globe, Database, FileSearch } from 'lucide-react'
import './Connectors.css'

interface Connector {
  id: string
  name: string
  icon: React.ReactNode
  enabled: boolean
}

const suggestedConnectors: Connector[] = [
  { id: 'legal-db', name: 'Legal Database', icon: <Database size={16} />, enabled: false },
  { id: 'browser', name: 'Browser Automation', icon: <Globe size={16} />, enabled: false },
  { id: 'file-search', name: 'File Search', icon: <FileSearch size={16} />, enabled: false }
]

export function Connectors() {
  const handleAddConnector = (connectorId: string) => {
    console.log('Add connector:', connectorId)
    // TODO: Implement connector activation
  }

  return (
    <div className="connectors-list">
      {suggestedConnectors.map((connector) => (
        <div key={connector.id} className="connector-item">
          <div className="connector-icon">{connector.icon}</div>
          <span className="connector-name">{connector.name}</span>
          <button
            className="connector-add-btn"
            onClick={() => handleAddConnector(connector.id)}
            title="Add connector"
          >
            <Plus size={14} />
          </button>
        </div>
      ))}

      <button className="see-all-btn">See all connectors</button>
    </div>
  )
}
