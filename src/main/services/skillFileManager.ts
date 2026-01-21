/**
 * Skill File Manager
 *
 * Manages SKILL.md files in the file system for OpenCode to discover.
 * OpenCode looks for skills in these locations:
 * - Project: .opencode/skill/<name>/SKILL.md
 * - Global: ~/.config/opencode/skill/<name>/SKILL.md
 */

import * as fs from 'fs'
import * as path from 'path'
import { app } from 'electron'
import type { Skill } from '@shared/types/database'

// Use both project and global config directories for skills
// Priority: project > global (OpenCode will discover both)
const GLOBAL_SKILL_DIR = path.join(app.getPath('home'), '.config', 'opencode', 'skill')

// Get project-level skill directory
// This will be used when a project path is available
let PROJECT_SKILL_DIR: string | null = null

export function setProjectSkillDir(projectPath: string): void {
  PROJECT_SKILL_DIR = path.join(projectPath, '.opencode', 'skill')
  console.log('[SkillFileManager] Project skill directory set to:', PROJECT_SKILL_DIR)
}

// Get the active skill directory (project if available, otherwise global)
function getActiveSkillDir(): string {
  return PROJECT_SKILL_DIR || GLOBAL_SKILL_DIR
}

/**
 * Convert skill name to valid directory name
 * Must be: lowercase, alphanumeric, single hyphen separators, 1-64 chars
 */
function toValidSkillName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')  // Replace non-alphanumeric with hyphens
    .replace(/^-+|-+$/g, '')       // Remove leading/trailing hyphens
    .replace(/-{2,}/g, '-')        // Replace multiple hyphens with single
    .slice(0, 64)                  // Limit to 64 chars
}

/**
 * Generate SKILL.md content with frontmatter
 */
function generateSkillContent(skill: Skill): string {
  const validName = toValidSkillName(skill.name)
  const description = (skill.description || skill.name).slice(0, 1024)

  // Build frontmatter
  const frontmatter = [
    '---',
    `name: ${validName}`,
    `description: ${description}`,
    'compatibility: opencode',
    '---',
    ''
  ].join('\n')

  // Use skill content or generate default
  let content = skill.content || `# ${skill.name}\n\n${skill.description || ''}`

  // Remove existing frontmatter from content if present
  // Match YAML frontmatter: ---\n...content...\n---
  const frontmatterRegex = /^---\n[\s\S]*?\n---\n*/
  content = content.replace(frontmatterRegex, '')

  return frontmatter + content
}

/**
 * Get the directory path for a skill
 */
function getSkillDir(skillName: string): string {
  const validName = toValidSkillName(skillName)
  return path.join(getActiveSkillDir(), validName)
}

/**
 * Get the full path to a skill's SKILL.md file
 */
function getSkillFilePath(skillName: string): string {
  return path.join(getSkillDir(skillName), 'SKILL.md')
}

/**
 * Create or update a SKILL.md file for the given skill
 */
export async function createSkillFile(skill: Skill): Promise<void> {
  const skillDir = getSkillDir(skill.name)
  const skillFile = getSkillFilePath(skill.name)

  console.log('[SkillFileManager] Creating skill file:', skillFile)

  // Ensure directory exists
  if (!fs.existsSync(skillDir)) {
    fs.mkdirSync(skillDir, { recursive: true })
  }

  // Generate and write content
  const content = generateSkillContent(skill)
  fs.writeFileSync(skillFile, content, 'utf-8')

  console.log('[SkillFileManager] Skill file created successfully')
}

/**
 * Remove a SKILL.md file for the given skill
 */
export async function removeSkillFile(skillName: string): Promise<void> {
  const skillDir = getSkillDir(skillName)
  const skillFile = getSkillFilePath(skillName)

  console.log('[SkillFileManager] Removing skill file:', skillFile)

  // Remove the SKILL.md file
  if (fs.existsSync(skillFile)) {
    fs.unlinkSync(skillFile)
  }

  // Try to remove the directory if empty
  if (fs.existsSync(skillDir)) {
    try {
      const files = fs.readdirSync(skillDir)
      if (files.length === 0) {
        fs.rmdirSync(skillDir)
      }
    } catch (e) {
      // Ignore errors when removing directory
    }
  }

  console.log('[SkillFileManager] Skill file removed successfully')
}

/**
 * Check if a skill file exists
 */
export function skillFileExists(skillName: string): boolean {
  return fs.existsSync(getSkillFilePath(skillName))
}

/**
 * Sync skill status with file system
 * - If active: ensure SKILL.md exists
 * - If not active: remove SKILL.md
 */
export async function syncSkillFile(skill: Skill): Promise<void> {
  if (skill.status === 'active') {
    await createSkillFile(skill)
  } else {
    await removeSkillFile(skill.name)
  }
}

/**
 * Get the global skill directory path
 */
export function getGlobalSkillDir(): string {
  return GLOBAL_SKILL_DIR
}

/**
 * Get the active skill directory path (project or global)
 */
export function getActiveSkillDirPath(): string {
  return getActiveSkillDir()
}

/**
 * List all skill directories in the active config (project or global)
 */
export function listSkillDirs(): string[] {
  const activeDir = getActiveSkillDir()
  if (!fs.existsSync(activeDir)) {
    return []
  }

  return fs.readdirSync(activeDir)
    .filter(name => {
      const skillFile = path.join(activeDir, name, 'SKILL.md')
      return fs.existsSync(skillFile)
    })
}
