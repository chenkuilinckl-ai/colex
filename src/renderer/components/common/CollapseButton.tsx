import React from 'react'
import { Icon } from './Icon'
import './CollapseButton.css'

interface CollapseButtonProps {
  collapsed: boolean
  onToggle: () => void
  position: 'left' | 'right'
  className?: string
  ariaLabel?: string
}

/**
 * CollapseButton - VSCode-style floating toggle button for collapsing sidebars
 *
 * Features:
 * - Appears on hover
 * - Icon changes based on collapsed state and position
 * - Smooth rotation animation
 */
export function CollapseButton({
  collapsed,
  onToggle,
  position,
  className = '',
  ariaLabel
}: CollapseButtonProps) {
  // Determine icon based on position and collapsed state
  const getIconName = (): string => {
    if (position === 'left') {
      return collapsed ? 'chevron_right' : 'chevron_left'
    } else {
      // position === 'right'
      return collapsed ? 'chevron_left' : 'chevron_right'
    }
  }

  // Auto-generate aria-label if not provided
  const getAriaLabel = (): string => {
    if (ariaLabel) return ariaLabel

    const side = position === 'left' ? 'sidebar' : 'inspector'
    const action = collapsed ? 'Expand' : 'Collapse'
    return `${action} ${side}`
  }

  return (
    <button
      className={`collapse-btn ${className}`}
      onClick={onToggle}
      aria-label={getAriaLabel()}
      title={getAriaLabel()}
      type="button"
    >
      <Icon name={getIconName()} size={16} />
    </button>
  )
}
