import { contextBridge, ipcRenderer } from 'electron'

// Types for the exposed API
export interface ElectronAPI {
  docker: {
    check: () => Promise<boolean>
    start: (projectPath: string) => Promise<{ success: boolean; serverUrl?: string; error?: string }>
    stop: () => Promise<void>
    status: () => Promise<'running' | 'stopped' | 'not_found'>
  }
  session: {
    create: (title?: string) => Promise<any>
    list: () => Promise<any[]>
    chat: (params: { sessionId: string; message: string; modelId: string; providerId: string }) => Promise<any>
    abort: (sessionId: string) => Promise<void>
    onEvent: (callback: (event: any) => void) => () => void
  }
  skill: {
    list: () => Promise<any[]>
    save: (skill: any) => Promise<void>
    delete: (skillId: string) => Promise<void>
  }
  file: {
    selectFolder: () => Promise<string | null>
  }
  config: {
    providers: () => Promise<any>
  }
  app: {
    getPath: (name: 'userData' | 'downloads' | 'documents') => Promise<string>
  }
}

const electronAPI: ElectronAPI = {
  docker: {
    check: () => ipcRenderer.invoke('docker:check'),
    start: (projectPath) => ipcRenderer.invoke('docker:start', projectPath),
    stop: () => ipcRenderer.invoke('docker:stop'),
    status: () => ipcRenderer.invoke('docker:status')
  },
  session: {
    create: (title) => ipcRenderer.invoke('session:create', title),
    list: () => ipcRenderer.invoke('session:list'),
    chat: (params) => ipcRenderer.invoke('session:chat', params),
    abort: (sessionId) => ipcRenderer.invoke('session:abort', sessionId),
    onEvent: (callback) => {
      const handler = (_: any, event: any) => callback(event)
      ipcRenderer.on('session:event', handler)
      return () => ipcRenderer.removeListener('session:event', handler)
    }
  },
  skill: {
    list: () => ipcRenderer.invoke('skill:list'),
    save: (skill) => ipcRenderer.invoke('skill:save', skill),
    delete: (skillId) => ipcRenderer.invoke('skill:delete', skillId)
  },
  file: {
    selectFolder: () => ipcRenderer.invoke('file:selectFolder')
  },
  config: {
    providers: () => ipcRenderer.invoke('config:providers')
  },
  app: {
    getPath: (name) => ipcRenderer.invoke('app:getPath', name)
  }
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)
