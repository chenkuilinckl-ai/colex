import { create } from 'zustand'
import type { Skill, SkillCategory } from '@shared/types/database'
import type { SkillPreset } from '@shared/skills/presets'

interface SkillState {
  skills: Skill[]
  selectedSkill: Skill | null
  isLoading: boolean
  error: string | null

  // Actions
  loadSkills: () => Promise<void>
  saveSkill: (skill: Partial<Skill>) => Promise<void>
  deleteSkill: (skillId: string) => Promise<void>
  selectSkill: (skillId: string | null) => void
  matchSkill: (input: string, files?: string[]) => Skill | null
  addFromPreset: (preset: SkillPreset) => Promise<void>
  toggleSkillStatus: (skillId: string) => Promise<void>
}

export const useSkillStore = create<SkillState>((set, get) => ({
  skills: [],
  selectedSkill: null,
  isLoading: false,
  error: null,

  loadSkills: async () => {
    set({ isLoading: true, error: null })
    try {
      const skills = await window.electronAPI.skill.list()
      set({ skills, isLoading: false })
    } catch (error) {
      set({ error: String(error), isLoading: false })
    }
  },

  saveSkill: async (skill: Partial<Skill>) => {
    set({ isLoading: true, error: null })
    try {
      await window.electronAPI.skill.save(skill)
      await get().loadSkills()
    } catch (error) {
      set({ error: String(error), isLoading: false })
    }
  },

  deleteSkill: async (skillId: string) => {
    set({ isLoading: true, error: null })
    try {
      await window.electronAPI.skill.delete(skillId)
      set((state) => ({
        skills: state.skills.filter((s) => s.id !== skillId),
        selectedSkill: state.selectedSkill?.id === skillId ? null : state.selectedSkill,
        isLoading: false
      }))
    } catch (error) {
      set({ error: String(error), isLoading: false })
    }
  },

  selectSkill: (skillId: string | null) => {
    if (!skillId) {
      set({ selectedSkill: null })
      return
    }
    const skill = get().skills.find((s) => s.id === skillId) || null
    set({ selectedSkill: skill })
  },

  matchSkill: (input: string, files?: string[]) => {
    const skills = get().skills.filter((s) => s.status === 'active')
    const inputLower = input.toLowerCase()

    for (const skill of skills) {
      // Check keyword triggers
      if (skill.triggers?.keywords?.some((kw) => inputLower.includes(kw.toLowerCase()))) {
        return skill
      }

      // Check file type triggers
      if (files && skill.triggers?.fileTypes) {
        const hasMatch = files.some((f) =>
          skill.triggers.fileTypes!.some((ext) => f.toLowerCase().endsWith(ext.toLowerCase()))
        )
        if (hasMatch) return skill
      }
    }

    return null
  },

  addFromPreset: async (preset: SkillPreset) => {
    set({ isLoading: true, error: null })
    try {
      const now = new Date().toISOString()
      const skill: Partial<Skill> = {
        id: `skill-${preset.id}-${Date.now()}`,
        name: preset.name,
        description: preset.description,
        icon: preset.icon,
        content: preset.content,
        triggers: preset.triggers,
        resources: {},
        category: preset.category as SkillCategory,
        status: 'active',
        is_builtin: false,
        created_at: now,
        updated_at: now
      }

      await window.electronAPI.skill.save(skill)
      await get().loadSkills()
    } catch (error) {
      set({ error: String(error), isLoading: false })
    }
  },

  toggleSkillStatus: async (skillId: string) => {
    const skill = get().skills.find((s) => s.id === skillId)
    if (!skill) return

    const newStatus = skill.status === 'active' ? 'disabled' : 'active'

    set({ isLoading: true, error: null })
    try {
      await window.electronAPI.skill.save({
        ...skill,
        status: newStatus,
        updated_at: new Date().toISOString()
      })
      await get().loadSkills()
    } catch (error) {
      set({ error: String(error), isLoading: false })
    }
  }
}))
