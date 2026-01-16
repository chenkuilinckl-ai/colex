import Database from 'better-sqlite3'
import { app } from 'electron'
import { join } from 'path'
import type { Session, Skill, FileChange, ToolCall, Artifact, Connector } from '@shared/types/database'

export class DatabaseService {
  private db: Database.Database | null = null

  async initialize(): Promise<void> {
    const dbPath = join(app.getPath('userData'), 'legal-cowork.db')
    this.db = new Database(dbPath)

    // Enable WAL mode for better performance
    this.db.pragma('journal_mode = WAL')

    // Create tables
    this.createTables()
  }

  private createTables(): void {
    this.db!.exec(`
      -- Sessions
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        title TEXT,
        project_path TEXT,
        parent_id TEXT,
        status TEXT DEFAULT 'idle',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      -- Messages (local cache)
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        role TEXT,
        content TEXT,
        cost REAL,
        tokens_input INTEGER,
        tokens_output INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      -- File changes
      CREATE TABLE IF NOT EXISTS file_changes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT,
        file_path TEXT,
        change_type TEXT,
        snapshot TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      -- Tool calls
      CREATE TABLE IF NOT EXISTS tool_calls (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        message_id TEXT,
        tool_name TEXT,
        tool_type TEXT,
        state TEXT,
        input TEXT,
        output TEXT,
        duration_ms INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      -- Artifacts
      CREATE TABLE IF NOT EXISTS artifacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT,
        file_path TEXT,
        mime_type TEXT,
        preview_data TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      -- Skills
      CREATE TABLE IF NOT EXISTS skills (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        icon TEXT,
        content TEXT NOT NULL,
        triggers TEXT,
        resources TEXT,
        category TEXT DEFAULT 'general',
        status TEXT DEFAULT 'draft',
        is_builtin INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      -- Skills market cache
      CREATE TABLE IF NOT EXISTS skill_market (
        id TEXT PRIMARY KEY,
        name TEXT,
        description TEXT,
        icon TEXT,
        category TEXT,
        author TEXT,
        version TEXT,
        rating REAL,
        download_count INTEGER,
        is_premium INTEGER DEFAULT 0,
        price REAL,
        preview_content TEXT,
        synced_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      -- Skill purchases
      CREATE TABLE IF NOT EXISTS skill_purchases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        skill_id TEXT,
        purchase_type TEXT,
        purchased_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        expires_at DATETIME
      );

      -- Connectors (MCP)
      CREATE TABLE IF NOT EXISTS connectors (
        id TEXT PRIMARY KEY,
        name TEXT,
        type TEXT,
        config TEXT,
        enabled INTEGER DEFAULT 1,
        is_premium INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      -- Create indexes
      CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id);
      CREATE INDEX IF NOT EXISTS idx_file_changes_session ON file_changes(session_id);
      CREATE INDEX IF NOT EXISTS idx_tool_calls_session ON tool_calls(session_id);
      CREATE INDEX IF NOT EXISTS idx_artifacts_session ON artifacts(session_id);
      CREATE INDEX IF NOT EXISTS idx_skills_category ON skills(category);
      CREATE INDEX IF NOT EXISTS idx_skills_status ON skills(status);
    `)
  }

  // Session operations
  async saveSession(session: Partial<Session>): Promise<void> {
    const stmt = this.db!.prepare(`
      INSERT OR REPLACE INTO sessions (id, title, project_path, parent_id, status, updated_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `)
    stmt.run(session.id, session.title, session.project_path, session.parent_id, session.status || 'idle')
  }

  async getSessions(): Promise<Session[]> {
    const stmt = this.db!.prepare('SELECT * FROM sessions ORDER BY updated_at DESC')
    return stmt.all() as Session[]
  }

  async getSession(id: string): Promise<Session | null> {
    const stmt = this.db!.prepare('SELECT * FROM sessions WHERE id = ?')
    return (stmt.get(id) as Session) || null
  }

  async updateSessionStatus(id: string, status: string): Promise<void> {
    const stmt = this.db!.prepare('UPDATE sessions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    stmt.run(status, id)
  }

  async deleteSession(id: string): Promise<void> {
    const stmt = this.db!.prepare('DELETE FROM sessions WHERE id = ?')
    stmt.run(id)
  }

  // Skill operations
  async saveSkill(skill: Partial<Skill>): Promise<void> {
    const stmt = this.db!.prepare(`
      INSERT OR REPLACE INTO skills (id, name, description, icon, content, triggers, resources, category, status, is_builtin, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `)
    stmt.run(
      skill.id,
      skill.name,
      skill.description,
      skill.icon,
      skill.content,
      JSON.stringify(skill.triggers),
      JSON.stringify(skill.resources),
      skill.category || 'general',
      skill.status || 'draft',
      skill.is_builtin ? 1 : 0
    )
  }

  async getSkills(): Promise<Skill[]> {
    const stmt = this.db!.prepare('SELECT * FROM skills ORDER BY name')
    const rows = stmt.all() as any[]
    return rows.map((row) => ({
      ...row,
      triggers: JSON.parse(row.triggers || '{}'),
      resources: JSON.parse(row.resources || '{}'),
      is_builtin: Boolean(row.is_builtin)
    }))
  }

  async getActiveSkills(): Promise<Skill[]> {
    const stmt = this.db!.prepare("SELECT * FROM skills WHERE status = 'active' ORDER BY name")
    const rows = stmt.all() as any[]
    return rows.map((row) => ({
      ...row,
      triggers: JSON.parse(row.triggers || '{}'),
      resources: JSON.parse(row.resources || '{}'),
      is_builtin: Boolean(row.is_builtin)
    }))
  }

  async deleteSkill(id: string): Promise<void> {
    const stmt = this.db!.prepare('DELETE FROM skills WHERE id = ?')
    stmt.run(id)
  }

  // File change operations
  async saveFileChange(change: Partial<FileChange>): Promise<void> {
    const stmt = this.db!.prepare(`
      INSERT INTO file_changes (session_id, file_path, change_type, snapshot)
      VALUES (?, ?, ?, ?)
    `)
    stmt.run(change.session_id, change.file_path, change.change_type, change.snapshot)
  }

  async getFileChanges(sessionId: string): Promise<FileChange[]> {
    const stmt = this.db!.prepare('SELECT * FROM file_changes WHERE session_id = ? ORDER BY created_at DESC')
    return stmt.all(sessionId) as FileChange[]
  }

  // Tool call operations
  async saveToolCall(toolCall: Partial<ToolCall>): Promise<void> {
    const stmt = this.db!.prepare(`
      INSERT OR REPLACE INTO tool_calls (id, session_id, message_id, tool_name, tool_type, state, input, output, duration_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    stmt.run(
      toolCall.id,
      toolCall.session_id,
      toolCall.message_id,
      toolCall.tool_name,
      toolCall.tool_type,
      toolCall.state,
      JSON.stringify(toolCall.input),
      JSON.stringify(toolCall.output),
      toolCall.duration_ms
    )
  }

  async getToolCalls(sessionId: string): Promise<ToolCall[]> {
    const stmt = this.db!.prepare('SELECT * FROM tool_calls WHERE session_id = ? ORDER BY created_at DESC')
    const rows = stmt.all(sessionId) as any[]
    return rows.map((row) => ({
      ...row,
      input: JSON.parse(row.input || '{}'),
      output: JSON.parse(row.output || '{}')
    }))
  }

  // Artifact operations
  async saveArtifact(artifact: Partial<Artifact>): Promise<number> {
    const stmt = this.db!.prepare(`
      INSERT INTO artifacts (session_id, file_path, mime_type, preview_data)
      VALUES (?, ?, ?, ?)
    `)
    const result = stmt.run(artifact.session_id, artifact.file_path, artifact.mime_type, artifact.preview_data)
    return result.lastInsertRowid as number
  }

  async getArtifacts(sessionId: string): Promise<Artifact[]> {
    const stmt = this.db!.prepare('SELECT * FROM artifacts WHERE session_id = ? ORDER BY created_at DESC')
    return stmt.all(sessionId) as Artifact[]
  }

  // Connector operations
  async saveConnector(connector: Partial<Connector>): Promise<void> {
    const stmt = this.db!.prepare(`
      INSERT OR REPLACE INTO connectors (id, name, type, config, enabled, is_premium)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    stmt.run(
      connector.id,
      connector.name,
      connector.type,
      JSON.stringify(connector.config),
      connector.enabled ? 1 : 0,
      connector.is_premium ? 1 : 0
    )
  }

  async getConnectors(): Promise<Connector[]> {
    const stmt = this.db!.prepare('SELECT * FROM connectors ORDER BY name')
    const rows = stmt.all() as any[]
    return rows.map((row) => ({
      ...row,
      config: JSON.parse(row.config || '{}'),
      enabled: Boolean(row.enabled),
      is_premium: Boolean(row.is_premium)
    }))
  }

  async deleteConnector(id: string): Promise<void> {
    const stmt = this.db!.prepare('DELETE FROM connectors WHERE id = ?')
    stmt.run(id)
  }

  close(): void {
    this.db?.close()
  }
}
