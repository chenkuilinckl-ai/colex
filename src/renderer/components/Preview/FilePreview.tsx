import React, { useEffect, useState } from 'react'
import { Icon } from '../common/Icon'
import { usePreviewStore, usePreviewFile, useIsPreviewOpen } from '../../stores/previewStore'
import './FilePreview.css'

// Simple syntax highlighting by language
function getLanguage(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || ''
  const langMap: Record<string, string> = {
    ts: 'typescript', tsx: 'typescript',
    js: 'javascript', jsx: 'javascript',
    py: 'python',
    go: 'go',
    rs: 'rust',
    java: 'java',
    cpp: 'cpp', c: 'c', h: 'c', hpp: 'cpp',
    css: 'css', scss: 'scss', less: 'less',
    json: 'json',
    yaml: 'yaml', yml: 'yaml',
    xml: 'xml',
    html: 'html', htm: 'html',
    sql: 'sql',
    sh: 'bash', bash: 'bash', zsh: 'bash',
    md: 'markdown', mdx: 'markdown'
  }
  return langMap[ext] || 'plaintext'
}

// Enhanced markdown renderer with more format support
function renderMarkdown(content: string): string {
  // Process code blocks first to avoid conflicts
  const codeBlocks: string[] = []
  let processed = content.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
    codeBlocks.push(`<pre><code class="language-${lang}">${escapeHtml(code)}</code></pre>`)
    return `__CODE_BLOCK_${codeBlocks.length - 1}__`
  })

  // Process inline code
  const inlineCodes: string[] = []
  processed = processed.replace(/`([^`]+)`/g, (_, code) => {
    inlineCodes.push(`<code>${escapeHtml(code)}</code>`)
    return `__INLINE_CODE_${inlineCodes.length - 1}__`
  })

  processed = processed
    // Headers (h4, h5, h6 added)
    .replace(/^###### (.*$)/gm, '<h6>$1</h6>')
    .replace(/^##### (.*$)/gm, '<h5>$1</h5>')
    .replace(/^#### (.*$)/gm, '<h4>$1</h4>')
    .replace(/^### (.*$)/gm, '<h3>$1</h3>')
    .replace(/^## (.*$)/gm, '<h2>$1</h2>')
    .replace(/^# (.*$)/gm, '<h1>$1</h1>')
    // Horizontal rule
    .replace(/^---$/gm, '<hr>')
    .replace(/^\*\*\*$/gm, '<hr>')
    // Blockquotes
    .replace(/^> (.*)$/gm, '<blockquote>$1</blockquote>')
    // Task lists
    .replace(/^- \[x\] (.*)$/gm, '<div class="task-item checked"><span class="checkbox">✓</span>$1</div>')
    .replace(/^- \[ \] (.*)$/gm, '<div class="task-item"><span class="checkbox">☐</span>$1</div>')
    // Unordered lists
    .replace(/^[\*\-] (.*)$/gm, '<li class="ul-item">$1</li>')
    // Ordered lists
    .replace(/^\d+\. (.*)$/gm, '<li class="ol-item">$1</li>')
    // Bold + Italic
    .replace(/\*\*\*(.*?)\*\*\*/g, '<strong><em>$1</em></strong>')
    // Bold
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.*?)__/g, '<strong>$1</strong>')
    // Italic
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/_(.*?)_/g, '<em>$1</em>')
    // Strikethrough
    .replace(/~~(.*?)~~/g, '<del>$1</del>')
    // Links
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    // Images
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" class="md-image">')
    // Highlight/mark
    .replace(/==(.*?)==/g, '<mark>$1</mark>')
    // Line breaks (but not in list items)
    .replace(/\n/g, '<br>')

  // Wrap consecutive list items
  processed = processed
    .replace(/(<li class="ul-item">.*?<\/li><br>)+/g, (match) =>
      '<ul>' + match.replace(/<br>/g, '') + '</ul>')
    .replace(/(<li class="ol-item">.*?<\/li><br>)+/g, (match) =>
      '<ol>' + match.replace(/<br>/g, '') + '</ol>')

  // Merge consecutive blockquotes
  processed = processed.replace(/(<blockquote>.*?<\/blockquote><br>)+/g, (match) => {
    const content = match
      .replace(/<blockquote>/g, '')
      .replace(/<\/blockquote>/g, '')
      .replace(/<br>/g, '<br>')
    return '<blockquote>' + content + '</blockquote>'
  })

  // Restore code blocks
  codeBlocks.forEach((block, i) => {
    processed = processed.replace(`__CODE_BLOCK_${i}__`, block)
  })

  // Restore inline codes
  inlineCodes.forEach((code, i) => {
    processed = processed.replace(`__INLINE_CODE_${i}__`, code)
  })

  return processed
}

// Escape HTML entities
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

export function FilePreview() {
  const previewFile = usePreviewFile()
  const isOpen = useIsPreviewOpen()
  const { closePreview, isLoading, error } = usePreviewStore()
  const [imageError, setImageError] = useState(false)

  // Reset image error when file changes
  useEffect(() => {
    setImageError(false)
  }, [previewFile?.path])

  if (!isOpen || !previewFile) {
    return null
  }

  const language = getLanguage(previewFile.name)

  return (
    <div className="file-preview">
      {/* Header */}
      <div className="preview-header">
        <div className="preview-file-info">
          <Icon name="description" size={18} />
          <span className="preview-filename">{previewFile.name}</span>
          <span className="preview-path">{previewFile.path}</span>
        </div>
        <div className="preview-actions">
          <button
            className="preview-action-btn"
            onClick={() => window.electronAPI.file.openInEditor(previewFile.path)}
            title="Open in editor"
          >
            <Icon name="open_in_new" size={16} />
          </button>
          <button
            className="preview-action-btn"
            onClick={() => window.electronAPI.file.revealInFolder(previewFile.path)}
            title="Reveal in folder"
          >
            <Icon name="folder_open" size={16} />
          </button>
          <button
            className="preview-action-btn close"
            onClick={closePreview}
            title="Close preview"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="preview-content">
        {isLoading && (
          <div className="preview-loading">
            <span className="spinner" />
            <span>Loading...</span>
          </div>
        )}

        {error && (
          <div className="preview-error">
            <Icon name="error" size={24} />
            <span>{error}</span>
          </div>
        )}

        {!isLoading && !error && (
          <>
            {/* Code preview */}
            {previewFile.type === 'code' && (
              <pre className={`preview-code language-${language}`}>
                <code>{previewFile.content || 'Unable to load file content'}</code>
              </pre>
            )}

            {/* Markdown preview */}
            {previewFile.type === 'markdown' && (
              <div
                className="preview-markdown"
                dangerouslySetInnerHTML={{
                  __html: renderMarkdown(previewFile.content || '')
                }}
              />
            )}

            {/* Text preview */}
            {previewFile.type === 'text' && (
              <pre className="preview-text">
                {previewFile.content || 'Unable to load file content'}
              </pre>
            )}

            {/* Image preview */}
            {previewFile.type === 'image' && !imageError && (
              <div className="preview-image-container">
                <img
                  src={`file://${previewFile.path}`}
                  alt={previewFile.name}
                  className="preview-image"
                  onError={() => setImageError(true)}
                />
              </div>
            )}

            {previewFile.type === 'image' && imageError && (
              <div className="preview-error">
                <Icon name="broken_image" size={48} />
                <span>Failed to load image</span>
              </div>
            )}

            {/* PDF preview */}
            {previewFile.type === 'pdf' && (
              <div className="preview-pdf-container">
                <iframe
                  src={`file://${previewFile.path}`}
                  className="preview-pdf"
                  title={previewFile.name}
                />
              </div>
            )}

            {/* Unknown type */}
            {previewFile.type === 'unknown' && (
              <div className="preview-unsupported">
                <Icon name="help_outline" size={48} />
                <span>Preview not available for this file type</span>
                <button
                  className="btn-primary"
                  onClick={() => window.electronAPI.file.openInEditor(previewFile.path)}
                >
                  Open in System Editor
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
