import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type DockerStatus = 'checking' | 'available' | 'not_available' | 'running' | 'starting' | 'stopped' | 'error'

export interface Provider {
  id: string
  name: string
  models: Array<{
    id: string
    name: string
    attachment?: boolean
    reasoning?: boolean
    context?: number
    output?: number
  }>
}

interface DockerState {
  dockerStatus: DockerStatus
  serverUrl: string | null
  error: string | null

  // Shared workspace path (user selected)
  workspacePath: string | null
  // Actual workspace path mounted in container
  containerWorkspacePath: string | null

  // Providers and models from OpenCode
  providers: Provider[]
  defaultModels: Record<string, string>
  selectedProviderId: string | null
  selectedModelId: string | null
  serviceReady: boolean

  // Actions
  checkDocker: () => Promise<void>
  startContainer: (projectPath: string) => Promise<boolean>
  restartWithWorkspace: (projectPath: string) => Promise<boolean>
  stopContainer: () => Promise<void>
  setWorkspacePath: (path: string | null) => void
  loadProviders: () => Promise<void>
  setSelectedModel: (providerId: string, modelId: string) => void
  checkServiceStatus: () => Promise<boolean>
}

export const useDockerStore = create<DockerState>()(
  persist(
    (set, get) => ({
      dockerStatus: 'checking',
      serverUrl: null,
      error: null,
      workspacePath: null,
      containerWorkspacePath: null,
      providers: [],
      defaultModels: {},
      selectedProviderId: null,
      selectedModelId: null,
      serviceReady: false,

      checkDocker: async () => {
        set({ dockerStatus: 'checking', error: null })
        try {
          const available = await window.electronAPI.docker.check()
          if (available) {
            const status = await window.electronAPI.docker.status()
            set({
              dockerStatus: status === 'running' ? 'running' : 'available'
            })
            // If running, check service status
            if (status === 'running') {
              get().checkServiceStatus()
            }
          } else {
            set({ dockerStatus: 'not_available' })
          }
        } catch (error) {
          set({ dockerStatus: 'error', error: String(error) })
        }
      },

      startContainer: async (projectPath: string) => {
        set({ dockerStatus: 'starting', error: null, workspacePath: projectPath })
        try {
          const result = await window.electronAPI.docker.start(projectPath)
          if (result.success && result.serverUrl) {
            set({
              dockerStatus: 'running',
              serverUrl: result.serverUrl,
              containerWorkspacePath: projectPath
            })
            // Wait a bit and check service status
            setTimeout(() => get().checkServiceStatus(), 2000)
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

      restartWithWorkspace: async (projectPath: string) => {
        const { containerWorkspacePath, dockerStatus } = get()

        // If same workspace, no need to restart
        if (containerWorkspacePath === projectPath && dockerStatus === 'running') {
          set({ workspacePath: projectPath })
          return true
        }

        // Stop current container if running
        if (dockerStatus === 'running') {
          set({ dockerStatus: 'starting', error: null })
          try {
            await window.electronAPI.docker.stop()
          } catch (error) {
            console.error('Failed to stop container:', error)
          }
        }

        // Start with new workspace
        return get().startContainer(projectPath)
      },

      stopContainer: async () => {
        try {
          await window.electronAPI.docker.stop()
          set({
            dockerStatus: 'stopped',
            serverUrl: null,
            serviceReady: false,
            providers: [],
            containerWorkspacePath: null
          })
        } catch (error) {
          set({ error: String(error) })
        }
      },

      setWorkspacePath: (path: string | null) => {
        set({ workspacePath: path })
      },

      checkServiceStatus: async () => {
        try {
          const ready = await window.electronAPI.config.isServiceReady()
          set({ serviceReady: ready })
          if (ready) {
            await get().loadProviders()
          }
          return ready
        } catch (error) {
          console.error('Failed to check service status:', error)
          set({ serviceReady: false })
          return false
        }
      },

      loadProviders: async () => {
        try {
          const result = await window.electronAPI.config.providers()
          if (result?.providers) {
            // Transform providers: SDK returns models as object, we need array
            const transformedProviders: Provider[] = result.providers.map((p: any) => {
              // Convert models object to array
              const modelsArray = p.models
                ? Object.entries(p.models).map(([id, model]: [string, any]) => ({
                    id,
                    name: model.name || id,
                    attachment: model.attachment,
                    reasoning: model.reasoning,
                    context: model.limit?.context,
                    output: model.limit?.output
                  }))
                : []

              return {
                id: p.id,
                name: p.name || p.id,
                models: modelsArray
              }
            })

            set({
              providers: transformedProviders,
              defaultModels: result.default || {}
            })

            // Auto-select first available provider/model if not already selected
            const { selectedProviderId, selectedModelId } = get()
            if (!selectedProviderId || !selectedModelId) {
              const firstProvider = transformedProviders[0]
              if (firstProvider?.models?.length > 0) {
                const defaultModelId = result.default?.[firstProvider.id] || firstProvider.models[0].id
                set({
                  selectedProviderId: firstProvider.id,
                  selectedModelId: defaultModelId
                })
              }
            }
          }
        } catch (error) {
          console.error('Failed to load providers:', error)
        }
      },

      setSelectedModel: (providerId: string, modelId: string) => {
        set({
          selectedProviderId: providerId,
          selectedModelId: modelId
        })
      }
    }),
    {
      name: 'docker-store',
      partialize: (state) => ({
        workspacePath: state.workspacePath,
        selectedProviderId: state.selectedProviderId,
        selectedModelId: state.selectedModelId
      })
    }
  )
)
