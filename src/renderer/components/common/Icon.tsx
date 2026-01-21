import React from 'react'

interface IconProps {
  name: string
  size?: number
  filled?: boolean
  className?: string
}

export function Icon({ name, size = 20, filled = false, className = '' }: IconProps) {
  return (
    <span
      className={`material-symbols-rounded ${filled ? 'filled' : ''} ${className}`}
      style={{ fontSize: size }}
    >
      {name}
    </span>
  )
}
