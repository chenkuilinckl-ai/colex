import React, { useState } from 'react'
import { Icon } from '../common/Icon'
import { useArtifacts } from '../../stores/inspectorStore'
import { usePreviewStore } from '../../stores/previewStore'
import './Artifacts.css'

// Get icon based on mime type or filename
function getFileIcon(mime?: string, filename?: string): string {
  if (mime) {
    if (mime.includes('spreadsheet') || mime.includes('excel')) {
      return 'table_chart'
    }
    if (mime.includes('image')) {
      return 'image'
    }
    if (mime.includes('pdf')) {
      return 'picture_as_pdf'
    }
  }

  // Check by filename extension
  if (filename) {
    const ext = filename.split('.').pop()?.toLowerCase()
    const codeExts = ['ts', 'tsx', 'js', 'jsx', 'py', 'go', 'rs', 'java', 'cpp', 'c', 'h', 'css', 'scss', 'less']
    const webExts = ['html', 'htm', 'vue', 'svelte']
    const dataExts = ['json', 'yaml', 'yml', 'xml', 'toml']
    const docExts = ['md', 'txt', 'rst']
    const imageExts = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico']

    if (ext && codeExts.includes(ext)) return 'code'
    if (ext && webExts.includes(ext)) return 'html'
    if (ext && dataExts.includes(ext)) return 'data_object'
    if (ext && docExts.includes(ext)) return 'article'
    if (ext && imageExts.includes(ext)) return 'image'
    if (ext === 'pdf') return 'picture_as_pdf'
  }

  return 'draft'
}

// Get file extension badge color
function getExtBadgeClass(filename?: string): string {
  if (!filename) return ''
  const ext = filename.split('.').pop()?.toLowerCase()
  const colors: Record<string, string> = {
    ts: 'ext-ts', tsx: 'ext-ts',
    js: 'ext-js', jsx: 'ext-js',
    py: 'ext-py',
    html: 'ext-html', htm: 'ext-html',
    css: 'ext-css', scss: 'ext-css',
    json: 'ext-json',
    md: 'ext-md'
  }
  return colors[ext || ''] || ''
}

export function Artifacts() {
  const artifacts = useArtifacts()
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const { openPreview } = usePreviewStore()

  // Handle preview file
  const handlePreview = async (artifact: typeof artifacts[0]) => {
    await openPreview({
      id: artifact.id,
      path: artifact.path,
      name: artifact.filename,
      mime: artifact.mime
    })
  }

  // Handle opening file in system editor
  const handleOpenFile = async (path: string) => {
    try {
      await window.electronAPI.file.openInEditor(path)
    } catch (error) {
      console.error('Failed to open file:', error)
    }
  }

  // Handle revealing file in finder/explorer
  const handleRevealFile = async (path: string) => {
    try {
      await window.electronAPI.file.revealInFolder(path)
    } catch (error) {
      console.error('Failed to reveal file:', error)
    }
  }

  if (artifacts.length === 0) {
    return (
      <div className="artifacts-empty">
        <div className="artifacts-placeholder">
          <Icon name="folder_open" size={24} />
        </div>
        <p className="artifacts-hint">Output files will appear here</p>
      </div>
    )
  }

  // Group by type: files vs patches
  const files = artifacts.filter(a => a.type === 'file')
  const patches = artifacts.filter(a => a.type === 'patch')

  return (
    <div className="artifacts-container">
      {/* File outputs */}
      {files.length > 0 && (
        <div className="artifacts-group">
          <div className="artifacts-group-header">
            <Icon name="output" size={14} />
            <span>Created/Modified ({files.length})</span>
          </div>
          <div className="artifacts-list">
            {files.map((artifact) => {
              const iconName = getFileIcon(artifact.mime, artifact.filename)
              const ext = artifact.filename?.split('.').pop()?.toLowerCase()
              const extBadgeClass = getExtBadgeClass(artifact.filename)
              const isExpanded = expandedId === artifact.id

              return (
                <div
                  key={artifact.id}
                  className={`artifact-item ${isExpanded ? 'expanded' : ''}`}
                  onClick={() => setExpandedId(isExpanded ? null : artifact.id)}
                >
                  <div className="artifact-main">
                    <div className="artifact-icon">
                      <Icon name={iconName} size={18} />
                    </div>
                    <div className="artifact-info">
                      <span className="artifact-name">{artifact.filename}</span>
                      {ext && <span className={`artifact-ext ${extBadgeClass}`}>.{ext}</span>}
                    </div>
                    <button
                      className="preview-btn"
                      onClick={(e) => { e.stopPropagation(); handlePreview(artifact) }}
                      title="Preview file"
                    >
                      <Icon name="visibility" size={16} />
                    </button>
                    <Icon name={isExpanded ? 'expand_less' : 'expand_more'} size={16} className="expand-icon" />
                  </div>

                  {isExpanded && (
                    <div className="artifact-details">
                      <div className="artifact-path-full">{artifact.path}</div>
                      <div className="artifact-actions">
                        <button
                          className="artifact-action"
                          onClick={(e) => { e.stopPropagation(); handlePreview(artifact) }}
                        >
                          <Icon name="visibility" size={14} />
                          <span>Preview</span>
                        </button>
                        <button
                          className="artifact-action"
                          onClick={(e) => { e.stopPropagation(); handleOpenFile(artifact.path) }}
                        >
                          <Icon name="open_in_new" size={14} />
                          <span>Open</span>
                        </button>
                        <button
                          className="artifact-action"
                          onClick={(e) => { e.stopPropagation(); handleRevealFile(artifact.path) }}
                        >
                          <Icon name="folder_open" size={14} />
                          <span>Reveal</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Patches (file changes) */}
      {patches.length > 0 && (
        <div className="artifacts-group">
          <div className="artifacts-group-header">
            <Icon name="difference" size={14} />
            <span>Changes ({patches.length})</span>
          </div>
          <div className="artifacts-list">
            {patches.map((patch) => (
              <div key={patch.id} className="artifact-item patch">
                <div className="artifact-main">
                  <div className="artifact-icon patch-icon">
                    <Icon name="difference" size={18} />
                  </div>
                  <div className="artifact-info">
                    <span className="artifact-name">{patch.filename}</span>
                  </div>
                </div>
                {patch.files && patch.files.length > 0 && (
                  <div className="patch-files">
                    {patch.files.slice(0, 5).map((file, i) => (
                      <span key={i} className="patch-file-item">
                        {file.split('/').pop()}
                      </span>
                    ))}
                    {patch.files.length > 5 && (
                      <span className="patch-more">+{patch.files.length - 5} more</span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
