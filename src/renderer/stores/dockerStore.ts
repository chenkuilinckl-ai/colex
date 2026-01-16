import { create } from 'zustand'

type DockerStatus = 'checking' | 'available' | 'not_available' | 'running' | 'starting' | 'error'

interface DockerState {
  dockerStatus: DockerStatus
  serverUrl: string | null
  error: string | null

  // Actions
  checkDocker: () => Promise<void>
  startContainer: (projectPath: string) => Promise<boolean>
  stopContainer: () => Promise<void>
}

export const useDockerStore = create<DockerState>((set, get) => ({
  dockerStatus: 'checking',
  serverUrl: null,
  error: null,

  checkDocker: async () => {
    set({ dockerStatus: 'checking', error: null })
    try {
      const available = await window.electronAPI.docker.check()
      if (available) {
        const status = await window.electronAPI.docker.status()
        set({
          dockerStatus: status === 'running' ? 'running' : 'available'
        })
      } else {
        set({ dockerStatus: 'not_available' })
      }
    } catch (error) {
      set({ dockerStatus: 'error', error: String(error) })
    }
  },

  startContainer: async (projectPath: string) => {
    set({ dockerStatus: 'starting', error: null })
    try {
      const result = await window.electronAPI.docker.start(projectPath)
      if (result.success && result.serverUrl) {
        set({
          dockerStatus: 'running',
          serverUrl: result.serverUrl
        })
        return true
      } else {
        set({
          dockerStatus: 'error',
          error: result.error || 'Failed to start container'
        })
        return false
      }
    } catch (error) {
      set({ dockerStatus: 'error', error: String(error) })
      return false
    }
  },

  stopContainer: async () => {
    try {
      await window.electronAPI.docker.stop()
      set({
        dockerStatus: 'available',
        serverUrl: null
      })
    } catch (error) {
      set({ error: String(error) })
    }
  }
}))
