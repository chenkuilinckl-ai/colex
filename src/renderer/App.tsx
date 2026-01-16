import React, { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Layout } from './components/Layout/Layout'
import { Home } from './pages/Home'
import { Workspace } from './pages/Workspace'
import { Skills } from './pages/Skills'
import { Connectors } from './pages/Connectors'
import { Settings } from './pages/Settings'
import { useSessionStore } from './stores/sessionStore'
import { useDockerStore } from './stores/dockerStore'

export function App() {
  const { checkDocker, dockerStatus } = useDockerStore()
  const { loadSessions } = useSessionStore()
  const [isInitializing, setIsInitializing] = useState(true)

  useEffect(() => {
    async function initialize() {
      await checkDocker()
      await loadSessions()
      setIsInitializing(false)
    }
    initialize()
  }, [])

  if (isInitializing) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <p>Initializing Legal Cowork...</p>
      </div>
    )
  }

  if (dockerStatus === 'not_available') {
    return (
      <div className="error-screen">
        <h1>Docker Required</h1>
        <p>Legal Cowork requires Docker to run. Please install Docker Desktop and restart the application.</p>
        <a
          href="https://www.docker.com/products/docker-desktop"
          target="_blank"
          rel="noopener noreferrer"
          className="btn-primary"
        >
          Download Docker Desktop
        </a>
      </div>
    )
  }

  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/workspace/:sessionId?" element={<Workspace />} />
          <Route path="/skills" element={<Skills />} />
          <Route path="/connectors" element={<Connectors />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  )
}
