import React from 'react'
import { FileText, FileSpreadsheet, FileImage, File } from 'lucide-react'
import type { Artifact } from '@shared/types/database'
import './Artifacts.css'

interface ArtifactsProps {
  artifacts?: Artifact[]
}

function getFileIcon(mimeType: string) {
  if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) {
    return FileSpreadsheet
  }
  if (mimeType.includes('image')) {
    return FileImage
  }
  if (mimeType.includes('text') || mimeType.includes('document')) {
    return FileText
  }
  return File
}

export function Artifacts({ artifacts = [] }: ArtifactsProps) {
  if (artifacts.length === 0) {
    return (
      <div className="artifacts-empty">
        <div className="artifacts-placeholder">
          <FileSpreadsheet size={24} />
        </div>
        <p className="artifacts-hint">Outputs created during the task land here.</p>
      </div>
    )
  }

  return (
    <div className="artifacts-list">
      {artifacts.map((artifact) => {
        const Icon = getFileIcon(artifact.mime_type)
        const filename = artifact.file_path.split('/').pop() || 'file'

        return (
          <div key={artifact.id} className="artifact-item">
            {artifact.preview_data ? (
              <img src={artifact.preview_data} alt={filename} className="artifact-preview" />
            ) : (
              <div className="artifact-icon">
                <Icon size={20} />
              </div>
            )}
            <span className="artifact-name">{filename}</span>
          </div>
        )
      })}
    </div>
  )
}
