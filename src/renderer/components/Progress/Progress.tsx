import React from 'react'
import { Check, Circle, Loader } from 'lucide-react'
import './Progress.css'

interface Step {
  id: string
  label: string
  status: 'pending' | 'running' | 'completed'
}

interface ProgressProps {
  steps?: Step[]
}

export function Progress({ steps = [] }: ProgressProps) {
  if (steps.length === 0) {
    return (
      <div className="progress-empty">
        <div className="progress-dots">
          <Circle size={20} className="dot pending" />
          <span className="dot-line" />
          <Circle size={20} className="dot pending" />
          <span className="dot-line" />
          <Circle size={20} className="dot pending" />
        </div>
        <p className="progress-hint">Steps will show as the task unfolds.</p>
      </div>
    )
  }

  return (
    <div className="progress-steps">
      {steps.map((step, index) => (
        <div key={step.id} className={`progress-step ${step.status}`}>
          <div className="step-indicator">
            {step.status === 'completed' && <Check size={14} />}
            {step.status === 'running' && <Loader size={14} className="spinning" />}
            {step.status === 'pending' && <Circle size={14} />}
          </div>
          <span className="step-label">{step.label}</span>
        </div>
      ))}
    </div>
  )
}
