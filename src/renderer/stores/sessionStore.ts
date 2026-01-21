import { create } from 'zustand'
import type { Session } from '@shared/types/database'

interface SessionState {
  sessions: Session[]
  currentSession: Session | null
  isLoading: boolean
  error: string | null

  // Actions
  loadSessions: () => Promise<void>
  createSession: (title?: string, projectPath?: string) => Promise<Session>
  selectSession: (sessionId: string) => void
  updateSessionStatus: (sessionId: string, status: Session['status']) => void
  deleteSession: (sessionId: string) => Promise<void>
}

export const useSessionStore = create<SessionState>((set, get) => ({
  sessions: [],
  currentSession: null,
  isLoading: false,
  error: null,

  loadSessions: async () => {
    set({ isLoading: true, error: null })
    try {
      const sessions = await window.electronAPI.session.list()
      set({ sessions, isLoading: false })
    } catch (error) {
      set({ error: String(error), isLoading: false })
    }
  },

  createSession: async (title?: string, projectPath?: string) => {
    set({ isLoading: true, error: null })
    try {
      const session = await window.electronAPI.session.create(title, projectPath)
      set((state) => ({
        sessions: [session, ...state.sessions],
        currentSession: session,
        isLoading: false
      }))
      return session
    } catch (error) {
      set({ error: String(error), isLoading: false })
      throw error
    }
  },

  selectSession: (sessionId: string) => {
    const session = get().sessions.find((s) => s.id === sessionId) || null
    set({ currentSession: session })
  },

  updateSessionStatus: (sessionId: string, status: Session['status']) => {
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === sessionId ? { ...s, status } : s)),
      currentSession:
        state.currentSession?.id === sessionId
          ? { ...state.currentSession, status }
          : state.currentSession
    }))
  },

  deleteSession: async (sessionId: string) => {
    set({ isLoading: true, error: null })
    try {
      // Note: Implement delete in IPC handler
      set((state) => ({
        sessions: state.sessions.filter((s) => s.id !== sessionId),
        currentSession: state.currentSession?.id === sessionId ? null : state.currentSession,
        isLoading: false
      }))
    } catch (error) {
      set({ error: String(error), isLoading: false })
    }
  }
}))
