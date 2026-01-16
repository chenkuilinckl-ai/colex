import React, { useEffect, useState } from 'react'
import { Plus, Search, Edit, Trash2, Play } from 'lucide-react'
import { useSkillStore } from '../../stores/skillStore'
import type { Skill } from '@shared/types/database'
import './Skills.css'

export function Skills() {
  const { skills, loadSkills, saveSkill, deleteSkill, selectSkill, selectedSkill } = useSkillStore()
  const [searchQuery, setSearchQuery] = useState('')
  const [isEditing, setIsEditing] = useState(false)
  const [editingSkill, setEditingSkill] = useState<Partial<Skill> | null>(null)

  useEffect(() => {
    loadSkills()
  }, [])

  const filteredSkills = skills.filter(
    (skill) =>
      skill.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      skill.description?.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const handleNewSkill = () => {
    setEditingSkill({
      id: `skill-${Date.now()}`,
      name: '',
      description: '',
      icon: '📄',
      content: '',
      triggers: { keywords: [] },
      category: 'general',
      status: 'draft'
    })
    setIsEditing(true)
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

  const handleToggleStatus = async (skill: Skill) => {
    await saveSkill({
      ...skill,
      status: skill.status === 'active' ? 'disabled' : 'active'
    })
  }

  return (
    <div className="skills-page">
      <div className="skills-sidebar">
        <div className="skills-header">
          <h2>Skills</h2>
          <button className="add-btn" onClick={handleNewSkill}>
            <Plus size={16} />
          </button>
        </div>

        <div className="search-box">
          <Search size={16} />
          <input
            type="text"
            placeholder="Search skills..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="skills-list">
          <h3 className="list-title">My Skills</h3>
          {filteredSkills.length === 0 ? (
            <p className="empty-hint">No skills found</p>
          ) : (
            filteredSkills.map((skill) => (
              <div
                key={skill.id}
                className={`skill-item ${selectedSkill?.id === skill.id ? 'selected' : ''}`}
                onClick={() => selectSkill(skill.id)}
              >
                <span className="skill-icon">{skill.icon || '📄'}</span>
                <div className="skill-info">
                  <span className="skill-name">{skill.name}</span>
                  <span className={`skill-status ${skill.status}`}>{skill.status}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="skills-content">
        {isEditing && editingSkill ? (
          <div className="skill-editor">
            <h2>{editingSkill.id ? 'Edit Skill' : 'New Skill'}</h2>

            <div className="form-group">
              <label>Name</label>
              <input
                type="text"
                value={editingSkill.name || ''}
                onChange={(e) => setEditingSkill({ ...editingSkill, name: e.target.value })}
                placeholder="Skill name"
              />
            </div>

            <div className="form-group">
              <label>Description</label>
              <input
                type="text"
                value={editingSkill.description || ''}
                onChange={(e) => setEditingSkill({ ...editingSkill, description: e.target.value })}
                placeholder="Brief description"
              />
            </div>

            <div className="form-group">
              <label>Icon (emoji)</label>
              <input
                type="text"
                value={editingSkill.icon || ''}
                onChange={(e) => setEditingSkill({ ...editingSkill, icon: e.target.value })}
                placeholder="📄"
              />
            </div>

            <div className="form-group">
              <label>Trigger Keywords (comma separated)</label>
              <input
                type="text"
                value={editingSkill.triggers?.keywords?.join(', ') || ''}
                onChange={(e) =>
                  setEditingSkill({
                    ...editingSkill,
                    triggers: {
                      ...editingSkill.triggers,
                      keywords: e.target.value.split(',').map((s) => s.trim())
                    }
                  })
                }
                placeholder="keyword1, keyword2"
              />
            </div>

            <div className="form-group">
              <label>Skill Content (SKILL.md)</label>
              <textarea
                value={editingSkill.content || ''}
                onChange={(e) => setEditingSkill({ ...editingSkill, content: e.target.value })}
                placeholder="# Skill Name&#10;&#10;## Description&#10;..."
                rows={20}
              />
            </div>

            <div className="form-actions">
              <button className="btn-secondary" onClick={() => setIsEditing(false)}>
                Cancel
              </button>
              <button className="btn-primary" onClick={handleSaveSkill}>
                Save Skill
              </button>
            </div>
          </div>
        ) : selectedSkill ? (
          <div className="skill-detail">
            <div className="detail-header">
              <div className="detail-title">
                <span className="detail-icon">{selectedSkill.icon || '📄'}</span>
                <h2>{selectedSkill.name}</h2>
              </div>
              <div className="detail-actions">
                <button className="btn-icon" onClick={() => handleToggleStatus(selectedSkill)}>
                  <Play size={16} />
                  <span>{selectedSkill.status === 'active' ? 'Disable' : 'Enable'}</span>
                </button>
                <button className="btn-icon" onClick={() => handleEditSkill(selectedSkill)}>
                  <Edit size={16} />
                  <span>Edit</span>
                </button>
                <button
                  className="btn-icon danger"
                  onClick={() => handleDeleteSkill(selectedSkill.id)}
                >
                  <Trash2 size={16} />
                  <span>Delete</span>
                </button>
              </div>
            </div>

            <p className="detail-description">{selectedSkill.description}</p>

            <div className="detail-section">
              <h3>Triggers</h3>
              <div className="tags">
                {selectedSkill.triggers?.keywords?.map((kw) => (
                  <span key={kw} className="tag">
                    {kw}
                  </span>
                ))}
              </div>
            </div>

            <div className="detail-section">
              <h3>Content Preview</h3>
              <pre className="content-preview">{selectedSkill.content}</pre>
            </div>
          </div>
        ) : (
          <div className="empty-state">
            <p>Select a skill to view details or create a new one</p>
          </div>
        )}
      </div>
    </div>
  )
}

export { Skills }
