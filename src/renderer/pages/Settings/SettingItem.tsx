import React from 'react'
import { Icon } from '../../components/common/Icon'

interface SettingItemProps {
  title: string
  description?: string
  icon?: string
  action?: React.ReactNode
  children?: React.ReactNode
}

export function SettingItem({ title, description, icon, action, children }: SettingItemProps) {
  return (
    <div className="setting-item">
      <div className="setting-item-content">
        {icon && <Icon name={icon} size={18} className="setting-icon" />}
        <div className="setting-text">
          <span className="setting-title">{title}</span>
          {description && <span className="setting-description">{description}</span>}
        </div>
      </div>
      {action && <div className="setting-action">{action}</div>}
      {children && <div className="setting-children">{children}</div>}
    </div>
  )
}
