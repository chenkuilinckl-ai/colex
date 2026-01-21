import React from 'react'
import { Icon } from '../../components/common/Icon'
import { PRESET_CATEGORIES, type SkillPreset, type PresetCategory } from '@shared/skills/presets'

interface PresetGalleryProps {
  onSelect: (preset: SkillPreset) => void
  onClose: () => void
  addedPresetIds: Set<string>
}

export function PresetGallery({ onSelect, onClose, addedPresetIds }: PresetGalleryProps) {
  return (
    <div className="preset-gallery-overlay" onClick={onClose}>
      <div className="preset-gallery" onClick={(e) => e.stopPropagation()}>
        <div className="preset-gallery-header">
          <h2>Add Skill from Templates</h2>
          <button className="close-btn" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>

        <div className="preset-gallery-content">
          {(Object.entries(PRESET_CATEGORIES) as [PresetCategory, typeof PRESET_CATEGORIES[PresetCategory]][]).map(
            ([categoryKey, category]) => (
              <div key={categoryKey} className="preset-category">
                <div className="preset-category-header">
                  <Icon name={category.icon} size={18} />
                  <h3>{category.label}</h3>
                </div>

                <div className="preset-grid">
                  {category.presets.map((preset) => {
                    const isAdded = addedPresetIds.has(preset.id)
                    return (
                      <div
                        key={preset.id}
                        className={`preset-card ${isAdded ? 'added' : ''}`}
                      >
                        <div className="preset-card-icon">
                          <Icon name={preset.icon} size={28} />
                        </div>
                        <div className="preset-card-info">
                          <h4>{preset.name}</h4>
                          <p>{preset.description}</p>
                        </div>
                        <button
                          className={`preset-add-btn ${isAdded ? 'added' : ''}`}
                          onClick={() => !isAdded && onSelect(preset)}
                          disabled={isAdded}
                        >
                          {isAdded ? (
                            <>
                              <Icon name="check" size={16} />
                              <span>Added</span>
                            </>
                          ) : (
                            <>
                              <Icon name="add" size={16} />
                              <span>Add</span>
                            </>
                          )}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          )}
        </div>

        <div className="preset-gallery-footer">
          <p>Select a template to add it to your skills. You can customize it after adding.</p>
        </div>
      </div>
    </div>
  )
}
