import React, { useRef, useEffect } from 'react'
import { Icon } from '../common/Icon'
import { useTodos, Todo } from '../../stores/inspectorStore'
import './Progress.css'

// Map OpenCode todo status to display status
function mapStatus(status: string): 'pending' | 'running' | 'completed' | 'cancelled' {
  switch (status) {
    case 'in_progress':
      return 'running'
    case 'completed':
      return 'completed'
    case 'cancelled':
      return 'cancelled'
    default:
      return 'pending'
  }
}

// Get priority badge color
function getPriorityClass(priority?: string): string {
  switch (priority) {
    case 'high':
      return 'priority-high'
    case 'medium':
      return 'priority-medium'
    case 'low':
      return 'priority-low'
    default:
      return ''
  }
}

export function Progress() {
  const todos = useTodos()

  // Track rendered IDs to only animate new items (prevents flicker)
  const renderedIdsRef = useRef<Set<string>>(new Set())

  // Update rendered IDs after render
  useEffect(() => {
    todos.forEach((todo, index) => {
      const id = todo.id || `todo-${index}`
      renderedIdsRef.current.add(id)
    })
  }, [todos])

  if (todos.length === 0) {
    return (
      <div className="progress-empty">
        <div className="progress-dots">
          <Icon name="radio_button_unchecked" size={18} className="dot pending" />
          <span className="dot-line" />
          <Icon name="radio_button_unchecked" size={18} className="dot pending" />
          <span className="dot-line" />
          <Icon name="radio_button_unchecked" size={18} className="dot pending" />
        </div>
        <p className="progress-hint">Task progress will appear here</p>
      </div>
    )
  }

  // Calculate progress stats
  const completedCount = todos.filter(t => t.status === 'completed').length
  const totalCount = todos.length
  const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0

  return (
    <div className="progress-container">
      {/* Progress bar */}
      <div className="progress-bar-container">
        <div className="progress-bar" style={{ width: `${progressPercent}%` }} />
        <span className="progress-text">{completedCount}/{totalCount} done</span>
      </div>

      {/* Todo list */}
      <div className="progress-steps">
        {todos.map((todo, index) => {
          const displayStatus = mapStatus(todo.status)
          const priorityClass = getPriorityClass(todo.priority)
          const itemId = todo.id || `todo-${index}`
          // Only add entering class for new items (not previously rendered)
          const isNew = !renderedIdsRef.current.has(itemId)
          const enteringClass = isNew ? 'entering' : ''

          // Show activeForm when in progress, otherwise show content
          const displayText = displayStatus === 'running' && todo.activeForm
            ? todo.activeForm
            : todo.content

          return (
            <div key={itemId} className={`progress-step ${displayStatus} ${priorityClass} ${enteringClass}`.trim()}>
              <div className="step-indicator">
                {displayStatus === 'completed' && <Icon name="check_circle" size={16} filled />}
                {displayStatus === 'running' && <span className="spinner" />}
                {displayStatus === 'pending' && <Icon name="radio_button_unchecked" size={16} />}
                {displayStatus === 'cancelled' && <Icon name="cancel" size={16} />}
              </div>
              <span className="step-label">{displayText}</span>
              {todo.priority === 'high' && (
                <span className="priority-badge high">high</span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
