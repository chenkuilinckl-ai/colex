import React, { useEffect, useState, useMemo } from 'react'
import { Icon } from '../../components/common/Icon'
import { useSkillStore } from '../../stores/skillStore'
import { PresetGallery } from './PresetGallery'
import { SKILL_PRESETS } from '@shared/skills/presets'
import type { Skill, SkillCategory } from '@shared/types/database'
import './Skills.css'

// Helper to detect if icon is an emoji or a Material Symbols name
function isEmoji(str: string): boolean {
  if (!str) return false
  const emojiRegex = /[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]|[\u{1F600}-\u{1F64F}]|[\u{1F680}-\u{1F6FF}]/u
  return emojiRegex.test(str)
}

// Render skill icon - either as emoji or Material Symbol
function SkillIcon({ icon, size = 20 }: { icon?: string | null; size?: number }) {
  if (!icon) {
    return <Icon name="description" size={size} />
  }

  if (isEmoji(icon)) {
    return <span style={{ fontSize: size }}>{icon}</span>
  }

  return <Icon name={icon} size={size} />
}

const CATEGORIES: Array<{ id: SkillCategory | 'all'; label: string; icon: string }> = [
  { id: 'all', label: 'All', icon: 'apps' },
  { id: 'file', label: 'File', icon: 'folder' },
  { id: 'coding', label: 'Coding', icon: 'code' },
  { id: 'writing', label: 'Writing', icon: 'edit_note' },
  { id: 'design', label: 'Design', icon: 'palette' },
  { id: 'general', label: 'General', icon: 'category' }
]

export function Skills() {
  const {
    skills,
    loadSkills,
    saveSkill,
    deleteSkill,
    selectSkill,
    selectedSkill,
    addFromPreset,
    toggleSkillStatus
  } = useSkillStore()

  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<SkillCategory | 'all'>('all')
  const [isEditing, setIsEditing] = useState(false)
  const [editingSkill, setEditingSkill] = useState<Partial<Skill> | null>(null)
  const [showPresetGallery, setShowPresetGallery] = useState(false)
  const [showAddMenu, setShowAddMenu] = useState(false)

  useEffect(() => {
    loadSkills()
  }, [])

  // Track which presets have already been added (by matching names)
  const addedPresetIds = useMemo(() => {
    const ids = new Set<string>()
    skills.forEach((skill) => {
      const matchingPreset = SKILL_PRESETS.find(
        (p) => skill.name === p.name || skill.id.includes(p.id)
      )
      if (matchingPreset) {
        ids.add(matchingPreset.id)
      }
    })
    return ids
  }, [skills])

  const filteredSkills = useMemo(() => {
    return skills.filter((skill) => {
      const matchesSearch =
        skill.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        skill.description?.toLowerCase().includes(searchQuery.toLowerCase())
      const matchesCategory = categoryFilter === 'all' || skill.category === categoryFilter
      return matchesSearch && matchesCategory
    })
  }, [skills, searchQuery, categoryFilter])

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: skills.length }
    skills.forEach((skill) => {
      counts[skill.category] = (counts[skill.category] || 0) + 1
    })
    return counts
  }, [skills])

  const handleNewSkill = () => {
    setEditingSkill({
      id: `skill-custom-${Date.now()}`,
      name: '',
      description: '',
      icon: '',
      content: '',
      triggers: { keywords: [] },
      resources: {},
      category: categoryFilter === 'all' ? 'general' : categoryFilter,
      status: 'draft',
      is_builtin: false
    })
    setIsEditing(true)
    setShowAddMenu(false)
  }

  const handleAddFromPreset = async (preset: typeof SKILL_PRESETS[0]) => {
    await addFromPreset(preset)
    setShowPresetGallery(false)
  }

  const handleEditSkill = (skill: Skill) => {
    setEditingSkill(skill)
    setIsEditing(true)
  }

  const handleSaveSkill = async () => {
    if (editingSkill) {
      await saveSkill(editingSkill)
      setIsEditing(false)
      setEditingSkill(null)
    }
  }

  const handleDeleteSkill = async (skillId: string) => {
    if (confirm('Are you sure you want to delete this skill?')) {
      await deleteSkill(skillId)
    }
  }

  const handleToggleStatus = async (skill: Skill, e: React.MouseEvent) => {
    e.stopPropagation()
    await toggleSkillStatus(skill.id)
  }

  return (
    <div className="skills-page">
      <div className="skills-sidebar">
        <div className="skills-header">
          <h2>Skills</h2>
          <div className="add-menu-container">
            <button
              className="add-btn"
              onClick={() => setShowAddMenu(!showAddMenu)}
              title="Add skill"
            >
              <Icon name="add" size={16} />
              <Icon name="expand_more" size={14} />
            </button>
            {showAddMenu && (
              <div className="add-menu">
                <button
                  onClick={() => {
                    setShowPresetGallery(true)
                    setShowAddMenu(false)
                  }}
                >
                  <Icon name="dashboard" size={16} />
                  <span>From Templates</span>
                </button>
                <button onClick={handleNewSkill}>
                  <Icon name="edit" size={16} />
                  <span>Create Custom</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="search-box">
          <Icon name="search" size={16} />
          <input
            type="text"
            placeholder="Search skills..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button className="clear-search" onClick={() => setSearchQuery('')}>
              <Icon name="close" size={14} />
            </button>
          )}
        </div>

        {/* Category Filter */}
        <div className="category-filter">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              className={`category-btn ${categoryFilter === cat.id ? 'active' : ''}`}
              onClick={() => setCategoryFilter(cat.id)}
            >
              <Icon name={cat.icon} size={14} />
              <span>{cat.label}</span>
              {categoryCounts[cat.id] > 0 && (
                <span className="category-count">{categoryCounts[cat.id]}</span>
              )}
            </button>
          ))}
        </div>

        <div className="skills-list">
          {filteredSkills.length === 0 ? (
            <div className="empty-hint">
              <Icon name="inventory_2" size={24} />
              <p>No skills found</p>
              <button
                className="btn-secondary"
                onClick={() => setShowPresetGallery(true)}
              >
                <Icon name="add" size={14} />
                Add from Templates
              </button>
            </div>
          ) : (
            filteredSkills.map((skill) => (
              <div
                key={skill.id}
                className={`skill-item ${selectedSkill?.id === skill.id ? 'selected' : ''} ${skill.status}`}
                onClick={() => selectSkill(skill.id)}
              >
                <span className="skill-icon">
                  <SkillIcon icon={skill.icon} size={20} />
                </span>
                <div className="skill-info">
                  <span className="skill-name">{skill.name}</span>
                  <div className="skill-meta">
                    <span className="skill-category">{skill.category}</span>
                  </div>
                </div>
                <label className="skill-toggle" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={skill.status === 'active'}
                    onChange={(e) => {
                      e.stopPropagation()
                      handleToggleStatus(skill, e as any)
                    }}
                  />
                  <span className="toggle-slider" />
                </label>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="skills-content">
        {isEditing && editingSkill ? (
          <div className="skill-editor">
            <div className="editor-header">
              <h2>{editingSkill.id?.includes('custom') ? 'New Skill' : 'Edit Skill'}</h2>
              <div className="editor-actions">
                <button className="btn-secondary" onClick={() => setIsEditing(false)}>
                  Cancel
                </button>
                <button className="btn-primary" onClick={handleSaveSkill}>
                  <Icon name="save" size={16} />
                  Save
                </button>
              </div>
            </div>

            <div className="editor-form">
              <div className="form-row">
                <div className="form-group">
                  <label>Name</label>
                  <input
                    type="text"
                    value={editingSkill.name || ''}
                    onChange={(e) => setEditingSkill({ ...editingSkill, name: e.target.value })}
                    placeholder="Skill name"
                  />
                </div>
                <div className="form-group icon-group">
                  <label>Icon</label>
                  <input
                    type="text"
                    value={editingSkill.icon || ''}
                    onChange={(e) => setEditingSkill({ ...editingSkill, icon: e.target.value })}
                    placeholder="Icon name or emoji"
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Description</label>
                <input
                  type="text"
                  value={editingSkill.description || ''}
                  onChange={(e) => setEditingSkill({ ...editingSkill, description: e.target.value })}
                  placeholder="Brief description of what this skill does"
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Category</label>
                  <select
                    value={editingSkill.category || 'general'}
                    onChange={(e) =>
                      setEditingSkill({
                        ...editingSkill,
                        category: e.target.value as SkillCategory
                      })
                    }
                  >
                    {CATEGORIES.filter((c) => c.id !== 'all').map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>Status</label>
                  <select
                    value={editingSkill.status || 'draft'}
                    onChange={(e) =>
                      setEditingSkill({
                        ...editingSkill,
                        status: e.target.value as Skill['status']
                      })
                    }
                  >
                    <option value="draft">Draft</option>
                    <option value="active">Active</option>
                    <option value="disabled">Disabled</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>Trigger Keywords</label>
                <input
                  type="text"
                  value={editingSkill.triggers?.keywords?.join(', ') || ''}
                  onChange={(e) =>
                    setEditingSkill({
                      ...editingSkill,
                      triggers: {
                        ...editingSkill.triggers,
                        keywords: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean)
                      }
                    })
                  }
                  placeholder="pdf, document, extract"
                />
                <span className="form-hint">Comma-separated keywords that trigger this skill</span>
              </div>

              <div className="form-group full-height">
                <label>Skill Content (SKILL.md)</label>
                <textarea
                  value={editingSkill.content || ''}
                  onChange={(e) => setEditingSkill({ ...editingSkill, content: e.target.value })}
                  placeholder="# Skill Name&#10;&#10;## Description&#10;Describe what this skill does...&#10;&#10;## Instructions&#10;..."
                />
              </div>
            </div>
          </div>
        ) : selectedSkill ? (
          <div className="skill-detail">
            <div className="detail-header">
              <div className="detail-title">
                <span className="detail-icon">
                  <SkillIcon icon={selectedSkill.icon} size={36} />
                </span>
                <div>
                  <h2>{selectedSkill.name}</h2>
                  <div className="detail-meta">
                    <span className={`status-badge ${selectedSkill.status}`}>
                      {selectedSkill.status}
                    </span>
                    <span className="category-badge">{selectedSkill.category}</span>
                  </div>
                </div>
              </div>
              <div className="detail-actions">
                <button
                  className="btn-icon"
                  onClick={(e) => handleToggleStatus(selectedSkill, e)}
                >
                  <Icon
                    name={selectedSkill.status === 'active' ? 'pause' : 'play_arrow'}
                    size={16}
                  />
                  <span>{selectedSkill.status === 'active' ? 'Disable' : 'Enable'}</span>
                </button>
                <button className="btn-icon" onClick={() => handleEditSkill(selectedSkill)}>
                  <Icon name="edit" size={16} />
                  <span>Edit</span>
                </button>
                <button
                  className="btn-icon danger"
                  onClick={() => handleDeleteSkill(selectedSkill.id)}
                >
                  <Icon name="delete" size={16} />
                  <span>Delete</span>
                </button>
              </div>
            </div>

            <p className="detail-description">{selectedSkill.description}</p>

            {selectedSkill.triggers?.keywords && selectedSkill.triggers.keywords.length > 0 && (
              <div className="detail-section">
                <h3>
                  <Icon name="bolt" size={16} />
                  Trigger Keywords
                </h3>
                <div className="tags">
                  {selectedSkill.triggers.keywords.map((kw) => (
                    <span key={kw} className="tag">
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="detail-section">
              <h3>
                <Icon name="description" size={16} />
                Content
              </h3>
              <pre className="content-preview">{selectedSkill.content}</pre>
            </div>
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-icon">
              <Icon name="auto_awesome" size={48} />
            </div>
            <h3>No skill selected</h3>
            <p>Select a skill from the list or add one from templates</p>
            <div className="empty-actions">
              <button className="btn-primary" onClick={() => setShowPresetGallery(true)}>
                <Icon name="dashboard" size={16} />
                Browse Templates
              </button>
              <button className="btn-secondary" onClick={handleNewSkill}>
                <Icon name="add" size={16} />
                Create Custom
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Preset Gallery Modal */}
      {showPresetGallery && (
        <PresetGallery
          onSelect={handleAddFromPreset}
          onClose={() => setShowPresetGallery(false)}
          addedPresetIds={addedPresetIds}
        />
      )}
    </div>
  )
}
