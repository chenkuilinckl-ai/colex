import React from 'react'
import { Progress } from '../Progress/Progress'
import { Artifacts } from '../Artifacts/Artifacts'
import { Context } from '../Context/Context'
import { Connectors } from '../Context/Connectors'
import './Inspector.css'

export function Inspector() {
  return (
    <aside className="inspector">
      <section className="inspector-section">
        <h3 className="section-title">Progress</h3>
        <Progress />
      </section>

      <section className="inspector-section">
        <h3 className="section-title">Artifacts</h3>
        <Artifacts />
      </section>

      <section className="inspector-section">
        <h3 className="section-title">Context</h3>
        <Context />
      </section>

      <section className="inspector-section">
        <h3 className="section-title">Suggested connectors</h3>
        <p className="section-hint">
          Cowork uses connectors to browse websites, manage tasks, and more.
        </p>
        <Connectors />
      </section>
    </aside>
  )
}
