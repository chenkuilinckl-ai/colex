import React, { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Layout } from './components/Layout/Layout'
import { Home } from './pages/Home'
import { Workspace } from './pages/Workspace'
import { Skills } from './pages/Skills'
import { Connectors } from './pages/Connectors'
import { Settings } from './pages/Settings'
import { PermissionRequestHandler } from './components/FolderPermission'
import { ErrorBoundary } from './components/ErrorBoundary'
import { useSessionStore } from './stores/sessionStore'
import { useDockerStore } from './stores/dockerStore'

export function App() {
  const { checkDocker, dockerStatus, workspacePath, startContainer } = useDockerStore()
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

  // Auto-connect when Docker is available and workspace path is set
  useEffect(() => {
    async function autoConnect() {
      if (dockerStatus === 'available' && workspacePath) {
        console.log('Auto-connecting to OpenCode service...')
        await startContainer(workspacePath)
      }
    }
    if (!isInitializing) {
      autoConnect()
    }
  }, [isInitializing, dockerStatus, workspacePath])

  if (isInitializing) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <p>Initializing Legalwork...</p>
      </div>
    )
  }

  if (dockerStatus === 'not_available') {
    return (
      <div className="error-screen">
        <h1>Docker Required</h1>
        <p>Legalwork requires Docker to run. Please install Docker Desktop and restart the application.</p>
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
    <ErrorBoundary>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Layout>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/workspace/:sessionId?" element={<Workspace />} />
            <Route path="/skills" element={<Skills />} />
            <Route path="/connectors" element={<Connectors />} />
            <Route path="/settings" element={<Settings />} />
          </Routes>
        </Layout>
        {/* Global permission request handler for AI access dialogs */}
        <PermissionRequestHandler />
      </BrowserRouter>
    </ErrorBoundary>
  )
}
