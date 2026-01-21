import { create } from 'zustand'
import { useLayoutStore } from './layoutStore'

export interface PreviewFile {
  id: string
  path: string
  name: string
  content?: string
  type: 'code' | 'image' | 'pdf' | 'text' | 'markdown' | 'unknown'
  mime?: string
}

interface PreviewState {
  // Current file being previewed
  previewFile: PreviewFile | null
  isPreviewOpen: boolean
  isLoading: boolean
  error: string | null

  // Actions
  openPreview: (file: Omit<PreviewFile, 'type'>) => Promise<void>
  closePreview: () => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
}

// Determine file type based on extension
function getFileType(filename: string, mime?: string): PreviewFile['type'] {
  const ext = filename.split('.').pop()?.toLowerCase() || ''

  // Code files
  const codeExts = ['ts', 'tsx', 'js', 'jsx', 'py', 'go', 'rs', 'java', 'cpp', 'c', 'h', 'hpp', 'css', 'scss', 'less', 'json', 'yaml', 'yml', 'xml', 'toml', 'sql', 'sh', 'bash', 'zsh', 'html', 'htm', 'vue', 'svelte']
  if (codeExts.includes(ext)) return 'code'

  // Markdown
  if (ext === 'md' || ext === 'mdx') return 'markdown'

  // Images
  const imageExts = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'bmp']
  if (imageExts.includes(ext) || mime?.startsWith('image/')) return 'image'

  // PDF
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf'

  // Plain text
  const textExts = ['txt', 'log', 'csv', 'ini', 'cfg', 'conf']
  if (textExts.includes(ext)) return 'text'

  return 'unknown'
}

export const usePreviewStore = create<PreviewState>((set, get) => ({
  previewFile: null,
  isPreviewOpen: false,
  isLoading: false,
  error: null,

  openPreview: async (file) => {
    set({ isLoading: true, error: null })

    // Collapse sidebar when preview opens
    useLayoutStore.getState().setSidebarCollapsedByPreview(true)

    try {
      const type = getFileType(file.name, file.mime)
      let content = file.content

      // If no content provided and it's a readable file, try to read it
      if (!content && type !== 'image' && type !== 'pdf') {
        try {
          const result = await window.electronAPI.file.readContent(file.path)
          content = result || undefined
        } catch (err) {
          console.error('Failed to read file content:', err)
        }
      }

      const previewFile: PreviewFile = {
        id: file.id,
        path: file.path,
        name: file.name,
        content,
        type,
        mime: file.mime
      }

      set({
        previewFile,
        isPreviewOpen: true,
        isLoading: false
      })
    } catch (error) {
      set({
        error: String(error),
        isLoading: false
      })
    }
  },

  closePreview: () => {
    // Restore sidebar state after preview closes
    useLayoutStore.getState().setSidebarCollapsedByPreview(false)

    set({
      previewFile: null,
      isPreviewOpen: false,
      error: null
    })
  },

  setLoading: (loading) => {
    set({ isLoading: loading })
  },

  setError: (error) => {
    set({ error })
  }
}))

// Helper hooks
export function usePreviewFile() {
  return usePreviewStore((state) => state.previewFile)
}

export function useIsPreviewOpen() {
  return usePreviewStore((state) => state.isPreviewOpen)
}
