import { create } from 'zustand'

interface LayoutState {
  // Sidebar collapse state
  sidebarCollapsed: boolean
  // Inspector collapse state
  inspectorCollapsed: boolean
  // Track if sidebar was collapsed by preview mode
  _collapsedByPreview: boolean
  // Store user's sidebar preference before preview forced collapse
  _userSidebarPreference: boolean

  // Toggle sidebar collapse
  toggleSidebar: () => void
  // Toggle inspector collapse
  toggleInspector: () => void
  // Set sidebar collapsed state (used internally)
  setSidebarCollapsed: (collapsed: boolean) => void
  // Set sidebar collapsed by preview mode
  setSidebarCollapsedByPreview: (collapsed: boolean) => void
  // Restore sidebar state after preview closes
  restoreSidebarAfterPreview: () => void
}

const SIDEBAR_COLLAPSED_KEY = 'sidebar-collapsed'
const INSPECTOR_COLLAPSED_KEY = 'inspector-collapsed'

// Load initial state from localStorage
const loadFromStorage = (key: string, defaultValue: boolean): boolean => {
  try {
    const stored = localStorage.getItem(key)
    return stored !== null ? stored === 'true' : defaultValue
  } catch {
    return defaultValue
  }
}

// Save state to localStorage
const saveToStorage = (key: string, value: boolean): void => {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    // Silently fail if localStorage is not available
  }
}

export const useLayoutStore = create<LayoutState>((set, get) => ({
  // Initial state from localStorage
  sidebarCollapsed: loadFromStorage(SIDEBAR_COLLAPSED_KEY, false),
  inspectorCollapsed: loadFromStorage(INSPECTOR_COLLAPSED_KEY, false),
  _collapsedByPreview: false,
  _userSidebarPreference: false,

  toggleSidebar: () => {
    const { sidebarCollapsed, _collapsedByPreview } = get()

    // Only allow user toggle if not forced by preview
    if (_collapsedByPreview) {
      return
    }

    const newState = !sidebarCollapsed
    set({ sidebarCollapsed: newState })
    saveToStorage(SIDEBAR_COLLAPSED_KEY, newState)
  },

  toggleInspector: () => {
    const { inspectorCollapsed } = get()
    const newState = !inspectorCollapsed
    set({ inspectorCollapsed: newState })
    saveToStorage(INSPECTOR_COLLAPSED_KEY, newState)
  },

  setSidebarCollapsed: (collapsed: boolean) => {
    set({ sidebarCollapsed: collapsed })
    saveToStorage(SIDEBAR_COLLAPSED_KEY, collapsed)
  },

  setSidebarCollapsedByPreview: (collapsed: boolean) => {
    const { sidebarCollapsed, _collapsedByPreview } = get()

    if (collapsed && !_collapsedByPreview) {
      // Preview is opening - save user's current state
      set({
        _userSidebarPreference: sidebarCollapsed,
        _collapsedByPreview: true,
        sidebarCollapsed: true
      })
    } else if (!collapsed && _collapsedByPreview) {
      // Preview is closing - restore user's state
      const { _userSidebarPreference } = get()
      set({
        sidebarCollapsed: _userSidebarPreference,
        _collapsedByPreview: false
      })
      saveToStorage(SIDEBAR_COLLAPSED_KEY, _userSidebarPreference)
    }
  },

  restoreSidebarAfterPreview: () => {
    const { _collapsedByPreview, _userSidebarPreference } = get()
    if (_collapsedByPreview) {
      set({
        sidebarCollapsed: _userSidebarPreference,
        _collapsedByPreview: false
      })
      saveToStorage(SIDEBAR_COLLAPSED_KEY, _userSidebarPreference)
    }
  }
}))

// Listen to storage changes from other windows/tabs
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === SIDEBAR_COLLAPSED_KEY && e.newValue !== null) {
      const newValue = e.newValue === 'true'
      useLayoutStore.setState({ sidebarCollapsed: newValue })
    } else if (e.key === INSPECTOR_COLLAPSED_KEY && e.newValue !== null) {
      const newValue = e.newValue === 'true'
      useLayoutStore.setState({ inspectorCollapsed: newValue })
    }
  })
}

// Export hook for checking sidebar state
export const useIsSidebarCollapsed = () => useLayoutStore(state => state.sidebarCollapsed)
export const useIsInspectorCollapsed = () => useLayoutStore(state => state.inspectorCollapsed)
