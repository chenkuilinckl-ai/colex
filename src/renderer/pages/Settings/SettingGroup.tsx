import React from 'react'
import { Icon } from '../../components/common/Icon'

interface SettingGroupProps {
  title: string
  description?: string
  icon?: string
  children: React.ReactNode
}

export function SettingGroup({ title, description, icon, children }: SettingGroupProps) {
  return (
    <div className="setting-group">
      <div className="setting-group-header">
        {icon && (
          <div className="group-icon">
            <Icon name={icon} size={20} />
          </div>
        )}
        <div className="group-text">
          <h4>{title}</h4>
          {description && <p>{description}</p>}
        </div>
      </div>
      <div className="setting-group-content">{children}</div>
    </div>
  )
}
