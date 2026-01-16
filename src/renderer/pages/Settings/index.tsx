import React, { useState } from 'react'
import { User, CreditCard, Bell, Shield, Palette } from 'lucide-react'
import './Settings.css'

type SettingsTab = 'account' | 'subscription' | 'notifications' | 'privacy' | 'appearance'

export function Settings() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('account')

  const tabs = [
    { id: 'account', label: 'Account', icon: User },
    { id: 'subscription', label: 'Subscription', icon: CreditCard },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'privacy', label: 'Privacy', icon: Shield },
    { id: 'appearance', label: 'Appearance', icon: Palette }
  ] as const

  return (
    <div className="settings-page">
      <div className="settings-sidebar">
        <h2>Settings</h2>
        <nav className="settings-nav">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={`nav-item ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <tab.icon size={16} />
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>
      </div>

      <div className="settings-content">
        {activeTab === 'account' && (
          <div className="settings-section">
            <h3>Account Settings</h3>
            <div className="form-group">
              <label>Display Name</label>
              <input type="text" placeholder="Your name" />
            </div>
            <div className="form-group">
              <label>Email</label>
              <input type="email" placeholder="your@email.com" />
            </div>
            <button className="btn-primary">Save Changes</button>
          </div>
        )}

        {activeTab === 'subscription' && (
          <div className="settings-section">
            <h3>Subscription</h3>
            <div className="plan-card">
              <div className="plan-header">
                <h4>Pro Plan</h4>
                <span className="plan-badge">Active</span>
              </div>
              <p className="plan-price">$20/month</p>
              <ul className="plan-features">
                <li>Unlimited tasks</li>
                <li>All Skills included</li>
                <li>Priority support</li>
              </ul>
              <button className="btn-secondary">Manage Subscription</button>
            </div>
          </div>
        )}

        {activeTab === 'notifications' && (
          <div className="settings-section">
            <h3>Notifications</h3>
            <div className="toggle-group">
              <label>
                <span>Task completion notifications</span>
                <input type="checkbox" defaultChecked />
              </label>
              <label>
                <span>Error alerts</span>
                <input type="checkbox" defaultChecked />
              </label>
              <label>
                <span>System updates</span>
                <input type="checkbox" />
              </label>
            </div>
          </div>
        )}

        {activeTab === 'privacy' && (
          <div className="settings-section">
            <h3>Privacy</h3>
            <div className="toggle-group">
              <label>
                <span>Share usage analytics</span>
                <input type="checkbox" />
              </label>
              <label>
                <span>Store conversation history locally</span>
                <input type="checkbox" defaultChecked />
              </label>
            </div>
            <button className="btn-danger">Clear All Local Data</button>
          </div>
        )}

        {activeTab === 'appearance' && (
          <div className="settings-section">
            <h3>Appearance</h3>
            <div className="form-group">
              <label>Theme</label>
              <select>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="system">System</option>
              </select>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export { Settings }
