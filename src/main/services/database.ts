import initSqlJs, { Database as SqlJsDatabase } from 'sql.js'
import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, existsSync } from 'fs'
import type { Session, Skill, FileChange, ToolCall, Artifact, Connector } from '@shared/types/database'
import type { MCPServerConfig } from '@shared/types/mcp'
import type { Task, TaskRecord } from '@shared/types/task'
import type { ConfigurableAgent, ConfigurableAgentRecord, AgentCategory } from '@shared/types/agent'

export class DatabaseService {
  private db: SqlJsDatabase | null = null
  private dbPath: string = ''

  async initialize(): Promise<void> {
    const SQL = await initSqlJs()
    this.dbPath = join(app.getPath('userData'), 'legal-cowork.db')

    // Load existing database or create new
    if (existsSync(this.dbPath)) {
      const buffer = readFileSync(this.dbPath)
      this.db = new SQL.Database(buffer)
    } else {
      this.db = new SQL.Database()
    }

    // Create tables
    this.createTables()
    this.save()

    // Seed built-in skills
    await this.seedBuiltinSkills()
  }

  private async seedBuiltinSkills(): Promise<void> {
    // No longer seeding built-in skills
    // Users can add skills from presets via the Skills page
    console.log('[Database] Skills table ready. Add skills from presets.')
  }

  private save(): void {
    if (this.db) {
      const data = this.db.export()
      const buffer = Buffer.from(data)
      writeFileSync(this.dbPath, buffer)
    }
  }

  private createTables(): void {
    this.db!.run(`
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

      -- MCP Servers (auto-management)
      CREATE TABLE IF NOT EXISTS mcp_servers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        run_mode TEXT NOT NULL DEFAULT 'local',
        command TEXT,
        args TEXT,
        environment TEXT,
        remote_url TEXT,
        remote_headers TEXT,
        assigned_port INTEGER,
        enabled INTEGER DEFAULT 1,
        auto_start INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      -- Todos (task progress)
      CREATE TABLE IF NOT EXISTS todos (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        content TEXT,
        active_form TEXT,
        status TEXT DEFAULT 'pending',
        priority TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      -- Tasks (task queue)
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        prompt TEXT NOT NULL,
        title TEXT NOT NULL,
        folders TEXT NOT NULL,
        priority TEXT DEFAULT 'normal',
        status TEXT DEFAULT 'queued',
        plan TEXT,
        result TEXT,
        session_id TEXT,
        error TEXT,
        progress INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        started_at DATETIME,
        completed_at DATETIME,
        paused_at DATETIME,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE SET NULL
      );

      -- Configurable Agents (for UI management)
      CREATE TABLE IF NOT EXISTS configurable_agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        icon TEXT,
        category TEXT DEFAULT 'custom',
        config TEXT NOT NULL,
        tools TEXT NOT NULL,
        permissions TEXT NOT NULL,
        status TEXT DEFAULT 'active',
        is_builtin INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      -- Create indexes
      CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id);
      CREATE INDEX IF NOT EXISTS idx_file_changes_session ON file_changes(session_id);
      CREATE INDEX IF NOT EXISTS idx_tool_calls_session ON tool_calls(session_id);
      CREATE INDEX IF NOT EXISTS idx_artifacts_session ON artifacts(session_id);
      CREATE INDEX IF NOT EXISTS idx_todos_session ON todos(session_id);
      CREATE INDEX IF NOT EXISTS idx_skills_category ON skills(category);
      CREATE INDEX IF NOT EXISTS idx_skills_status ON skills(status);
      CREATE INDEX IF NOT EXISTS idx_mcp_servers_type ON mcp_servers(type);
      CREATE INDEX IF NOT EXISTS idx_mcp_servers_port ON mcp_servers(assigned_port);
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
      CREATE INDEX IF NOT EXISTS idx_tasks_session ON tasks(session_id);
      CREATE INDEX IF NOT EXISTS idx_configurable_agents_category ON configurable_agents(category);
      CREATE INDEX IF NOT EXISTS idx_configurable_agents_status ON configurable_agents(status);
    `)

    // Run migrations for existing databases
    this.runMigrations()
  }

  private runMigrations(): void {
    // Migration: Add active_form column to todos table if it doesn't exist
    try {
      const columns = this.getAll("PRAGMA table_info(todos)")
      const hasActiveForm = columns.some((col: any) => col.name === 'active_form')
      if (!hasActiveForm) {
        this.db!.run("ALTER TABLE todos ADD COLUMN active_form TEXT")
        this.save()
        console.log('[Database] Migration: Added active_form column to todos table')
      }
    } catch (error) {
      console.error('[Database] Migration error:', error)
    }
  }

  private runQuery(sql: string, params: any[] = []): void {
    this.db!.run(sql, params)
    this.save()
  }

  private getAll(sql: string, params: any[] = []): any[] {
    const stmt = this.db!.prepare(sql)
    if (params.length > 0) {
      stmt.bind(params)
    }
    const results: any[] = []
    while (stmt.step()) {
      const row = stmt.getAsObject()
      results.push(row)
    }
    stmt.free()
    return results
  }

  private getOne(sql: string, params: any[] = []): any | null {
    const results = this.getAll(sql, params)
    return results.length > 0 ? results[0] : null
  }

  // Session operations
  async saveSession(session: Partial<Session>): Promise<void> {
    // Convert undefined to null for SQLite compatibility
    this.runQuery(
      `INSERT OR REPLACE INTO sessions (id, title, project_path, parent_id, status, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))`,
      [
        session.id ?? null,
        session.title ?? null,
        session.project_path ?? null,
        session.parent_id ?? null,
        session.status || 'idle'
      ]
    )
  }

  async getSessions(): Promise<Session[]> {
    return this.getAll('SELECT * FROM sessions ORDER BY updated_at DESC') as Session[]
  }

  async getSession(id: string): Promise<Session | null> {
    return this.getOne('SELECT * FROM sessions WHERE id = ?', [id]) as Session | null
  }

  async updateSessionStatus(id: string, status: string): Promise<void> {
    this.runQuery("UPDATE sessions SET status = ?, updated_at = datetime('now') WHERE id = ?", [status, id])
  }

  async deleteSession(id: string): Promise<void> {
    this.runQuery('DELETE FROM sessions WHERE id = ?', [id])
  }

  // Skill operations
  async saveSkill(skill: Partial<Skill>): Promise<void> {
    this.runQuery(
      `INSERT OR REPLACE INTO skills (id, name, description, icon, content, triggers, resources, category, status, is_builtin, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [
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
      ]
    )
  }

  async getSkills(): Promise<Skill[]> {
    const rows = this.getAll('SELECT * FROM skills ORDER BY name')
    return rows.map((row) => ({
      ...row,
      triggers: JSON.parse(row.triggers || '{}'),
      resources: JSON.parse(row.resources || '{}'),
      is_builtin: Boolean(row.is_builtin)
    }))
  }

  async getActiveSkills(): Promise<Skill[]> {
    const rows = this.getAll("SELECT * FROM skills WHERE status = 'active' ORDER BY name")
    return rows.map((row) => ({
      ...row,
      triggers: JSON.parse(row.triggers || '{}'),
      resources: JSON.parse(row.resources || '{}'),
      is_builtin: Boolean(row.is_builtin)
    }))
  }

  async deleteSkill(id: string): Promise<void> {
    this.runQuery('DELETE FROM skills WHERE id = ?', [id])
  }

  // File change operations
  async saveFileChange(change: Partial<FileChange>): Promise<void> {
    this.runQuery(
      `INSERT INTO file_changes (session_id, file_path, change_type, snapshot)
       VALUES (?, ?, ?, ?)`,
      [change.session_id, change.file_path, change.change_type, change.snapshot]
    )
  }

  async getFileChanges(sessionId: string): Promise<FileChange[]> {
    return this.getAll(
      'SELECT * FROM file_changes WHERE session_id = ? ORDER BY created_at DESC',
      [sessionId]
    ) as FileChange[]
  }

  // Tool call operations
  async saveToolCall(toolCall: Partial<ToolCall>): Promise<void> {
    this.runQuery(
      `INSERT OR REPLACE INTO tool_calls (id, session_id, message_id, tool_name, tool_type, state, input, output, duration_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        toolCall.id,
        toolCall.session_id,
        toolCall.message_id,
        toolCall.tool_name,
        toolCall.tool_type,
        toolCall.state,
        JSON.stringify(toolCall.input),
        JSON.stringify(toolCall.output),
        toolCall.duration_ms
      ]
    )
  }

  async getToolCalls(sessionId: string): Promise<ToolCall[]> {
    const rows = this.getAll('SELECT * FROM tool_calls WHERE session_id = ? ORDER BY created_at DESC', [sessionId])
    return rows.map((row) => ({
      ...row,
      input: JSON.parse(row.input || '{}'),
      output: JSON.parse(row.output || '{}')
    }))
  }

  // Artifact operations
  async saveArtifact(artifact: Partial<Artifact>): Promise<number> {
    this.runQuery(
      `INSERT INTO artifacts (session_id, file_path, mime_type, preview_data)
       VALUES (?, ?, ?, ?)`,
      [artifact.session_id, artifact.file_path, artifact.mime_type, artifact.preview_data]
    )
    const result = this.getOne('SELECT last_insert_rowid() as id')
    return result?.id || 0
  }

  async getArtifacts(sessionId: string): Promise<Artifact[]> {
    return this.getAll('SELECT * FROM artifacts WHERE session_id = ? ORDER BY created_at DESC', [
      sessionId
    ]) as Artifact[]
  }

  // Message operations
  async saveMessage(message: {
    id: string
    session_id: string
    role: string
    content: string
    cost?: number
    tokens_input?: number
    tokens_output?: number
  }): Promise<void> {
    this.runQuery(
      `INSERT OR REPLACE INTO messages (id, session_id, role, content, cost, tokens_input, tokens_output)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        message.id,
        message.session_id,
        message.role,
        message.content,
        message.cost ?? null,
        message.tokens_input ?? null,
        message.tokens_output ?? null
      ]
    )
  }

  async getMessages(sessionId: string): Promise<any[]> {
    return this.getAll(
      'SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC',
      [sessionId]
    )
  }

  async deleteMessage(id: string): Promise<void> {
    this.runQuery('DELETE FROM messages WHERE id = ?', [id])
  }

  // Todo operations
  async saveTodo(todo: {
    id: string
    session_id: string
    content: string
    status: string
    priority?: string
  }): Promise<void> {
    this.runQuery(
      `INSERT OR REPLACE INTO todos (id, session_id, content, status, priority, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))`,
      [
        todo.id,
        todo.session_id,
        todo.content,
        todo.status,
        todo.priority ?? null
      ]
    )
  }

  async saveTodos(sessionId: string, todos: Array<{
    id?: string
    content: string
    activeForm?: string
    status: string
    priority?: string
  }>): Promise<void> {
    // Delete existing todos for this session
    this.runQuery('DELETE FROM todos WHERE session_id = ?', [sessionId])

    // Insert new todos
    for (let i = 0; i < todos.length; i++) {
      const todo = todos[i]
      const id = todo.id || `todo-${sessionId}-${i}`
      this.runQuery(
        `INSERT INTO todos (id, session_id, content, active_form, status, priority, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
        [id, sessionId, todo.content, todo.activeForm ?? null, todo.status, todo.priority ?? null]
      )
    }
  }

  async getTodos(sessionId: string): Promise<any[]> {
    return this.getAll(
      'SELECT * FROM todos WHERE session_id = ? ORDER BY created_at ASC',
      [sessionId]
    )
  }

  async deleteTodo(id: string): Promise<void> {
    this.runQuery('DELETE FROM todos WHERE id = ?', [id])
  }

  // Connector operations
  async saveConnector(connector: Partial<Connector>): Promise<void> {
    this.runQuery(
      `INSERT OR REPLACE INTO connectors (id, name, type, config, enabled, is_premium)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        connector.id,
        connector.name,
        connector.type,
        JSON.stringify(connector.config),
        connector.enabled ? 1 : 0,
        connector.is_premium ? 1 : 0
      ]
    )
  }

  async getConnectors(): Promise<Connector[]> {
    const rows = this.getAll('SELECT * FROM connectors ORDER BY name')
    return rows.map((row) => ({
      ...row,
      config: JSON.parse(row.config || '{}'),
      enabled: Boolean(row.enabled),
      is_premium: Boolean(row.is_premium)
    }))
  }

  async deleteConnector(id: string): Promise<void> {
    this.runQuery('DELETE FROM connectors WHERE id = ?', [id])
  }

  // API Key operations (stored as encrypted JSON in a settings table)
  async getApiKeys(): Promise<{ apiKeys: Record<string, string>; baseUrls: Record<string, string> }> {
    // Ensure settings table exists
    this.db!.run(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      )
    `)

    const apiKeysRow = this.getOne("SELECT value FROM settings WHERE key = 'api_keys'")
    const baseUrlsRow = this.getOne("SELECT value FROM settings WHERE key = 'base_urls'")

    return {
      apiKeys: apiKeysRow ? JSON.parse(apiKeysRow.value) : {},
      baseUrls: baseUrlsRow ? JSON.parse(baseUrlsRow.value) : {}
    }
  }

  async saveApiKeys(
    apiKeys: Record<string, string>,
    baseUrls: Record<string, string>
  ): Promise<void> {
    // Ensure settings table exists
    this.db!.run(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      )
    `)

    this.runQuery(
      "INSERT OR REPLACE INTO settings (key, value) VALUES ('api_keys', ?)",
      [JSON.stringify(apiKeys)]
    )
    this.runQuery(
      "INSERT OR REPLACE INTO settings (key, value) VALUES ('base_urls', ?)",
      [JSON.stringify(baseUrls)]
    )
  }

  // Get environment variables for Docker
  async getDockerEnvVars(): Promise<Record<string, string>> {
    const { apiKeys, baseUrls } = await this.getApiKeys()
    const env: Record<string, string> = {}

    // Map provider IDs to environment variable names
    const keyMapping: Record<string, string> = {
      google: 'GOOGLE_GENERATIVE_AI_API_KEY',
      openai: 'OPENAI_API_KEY',
      anthropic: 'ANTHROPIC_API_KEY',
      'openai-compatible': 'OPENAI_COMPATIBLE_API_KEY'
    }

    for (const [providerId, apiKey] of Object.entries(apiKeys)) {
      if (apiKey && keyMapping[providerId]) {
        env[keyMapping[providerId]] = apiKey
      }
    }

    // Add base URL for OpenAI-compatible
    if (baseUrls['openai-compatible']) {
      env['OPENAI_COMPATIBLE_BASE_URL'] = baseUrls['openai-compatible']
    }

    return env
  }

  // MCP Server operations
  async saveMCPServer(server: MCPServerConfig): Promise<void> {
    this.runQuery(
      `INSERT OR REPLACE INTO mcp_servers (
        id, name, type, run_mode, command, args, environment,
        remote_url, remote_headers, assigned_port, enabled, auto_start, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [
        server.id,
        server.name,
        server.type,
        server.runMode,
        server.command ? JSON.stringify(server.command) : null,
        server.args ? JSON.stringify(server.args) : null,
        server.environment ? JSON.stringify(server.environment) : null,
        server.remoteUrl || null,
        server.remoteHeaders ? JSON.stringify(server.remoteHeaders) : null,
        server.assignedPort || null,
        server.enabled ? 1 : 0,
        server.autoStart ? 1 : 0
      ]
    )
  }

  async getMCPServers(): Promise<MCPServerConfig[]> {
    const rows = this.getAll('SELECT * FROM mcp_servers ORDER BY name')
    return rows.map((row) => this.parseMCPServerRow(row))
  }

  async getMCPServer(id: string): Promise<MCPServerConfig | null> {
    const row = this.getOne('SELECT * FROM mcp_servers WHERE id = ?', [id])
    return row ? this.parseMCPServerRow(row) : null
  }

  async getMCPServerByPort(port: number): Promise<MCPServerConfig | null> {
    const row = this.getOne('SELECT * FROM mcp_servers WHERE assigned_port = ?', [port])
    return row ? this.parseMCPServerRow(row) : null
  }

  async getEnabledMCPServers(): Promise<MCPServerConfig[]> {
    const rows = this.getAll('SELECT * FROM mcp_servers WHERE enabled = 1 ORDER BY name')
    return rows.map((row) => this.parseMCPServerRow(row))
  }

  async getAutoStartMCPServers(): Promise<MCPServerConfig[]> {
    const rows = this.getAll('SELECT * FROM mcp_servers WHERE enabled = 1 AND auto_start = 1 ORDER BY name')
    return rows.map((row) => this.parseMCPServerRow(row))
  }

  async deleteMCPServer(id: string): Promise<void> {
    this.runQuery('DELETE FROM mcp_servers WHERE id = ?', [id])
  }

  async updateMCPServerEnabled(id: string, enabled: boolean): Promise<void> {
    this.runQuery(
      "UPDATE mcp_servers SET enabled = ?, updated_at = datetime('now') WHERE id = ?",
      [enabled ? 1 : 0, id]
    )
  }

  async updateMCPServerPort(id: string, port: number): Promise<void> {
    this.runQuery(
      "UPDATE mcp_servers SET assigned_port = ?, updated_at = datetime('now') WHERE id = ?",
      [port, id]
    )
  }

  private parseMCPServerRow(row: any): MCPServerConfig {
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      runMode: row.run_mode,
      command: row.command ? JSON.parse(row.command) : undefined,
      args: row.args ? JSON.parse(row.args) : undefined,
      environment: row.environment ? JSON.parse(row.environment) : undefined,
      remoteUrl: row.remote_url || undefined,
      remoteHeaders: row.remote_headers ? JSON.parse(row.remote_headers) : undefined,
      assignedPort: row.assigned_port || undefined,
      enabled: Boolean(row.enabled),
      autoStart: Boolean(row.auto_start),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }
  }

  // Task operations
  async saveTask(task: Task): Promise<void> {
    this.runQuery(
      `INSERT OR REPLACE INTO tasks (
        id, prompt, title, folders, priority, status, plan, result,
        session_id, error, progress, created_at, started_at, completed_at, paused_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        task.id,
        task.prompt,
        task.title,
        JSON.stringify(task.folders),
        task.priority,
        task.status,
        task.plan ? JSON.stringify(task.plan) : null,
        task.result ? JSON.stringify(task.result) : null,
        task.sessionId || null,
        task.error || null,
        task.progress || 0,
        task.createdAt ? new Date(task.createdAt).toISOString() : new Date().toISOString(),
        task.startedAt ? new Date(task.startedAt).toISOString() : null,
        task.completedAt ? new Date(task.completedAt).toISOString() : null,
        task.pausedAt ? new Date(task.pausedAt).toISOString() : null
      ]
    )
  }

  async getTasks(): Promise<Task[]> {
    const rows = this.getAll('SELECT * FROM tasks ORDER BY created_at DESC')
    return rows.map((row) => this.parseTaskRow(row))
  }

  async getTask(id: string): Promise<Task | null> {
    const row = this.getOne('SELECT * FROM tasks WHERE id = ?', [id])
    return row ? this.parseTaskRow(row) : null
  }

  async getTasksByStatus(status: string): Promise<Task[]> {
    const rows = this.getAll('SELECT * FROM tasks WHERE status = ? ORDER BY created_at DESC', [status])
    return rows.map((row) => this.parseTaskRow(row))
  }

  async getQueuedTasks(): Promise<Task[]> {
    const rows = this.getAll(
      "SELECT * FROM tasks WHERE status IN ('queued', 'approved') ORDER BY " +
      "CASE priority WHEN 'high' THEN 1 WHEN 'normal' THEN 2 WHEN 'low' THEN 3 END, created_at ASC"
    )
    return rows.map((row) => this.parseTaskRow(row))
  }

  async updateTaskStatus(id: string, status: string, error?: string): Promise<void> {
    if (error) {
      this.runQuery(
        'UPDATE tasks SET status = ?, error = ? WHERE id = ?',
        [status, error, id]
      )
    } else {
      this.runQuery(
        'UPDATE tasks SET status = ? WHERE id = ?',
        [status, id]
      )
    }
  }

  async updateTaskProgress(id: string, progress: number): Promise<void> {
    this.runQuery(
      'UPDATE tasks SET progress = ? WHERE id = ?',
      [progress, id]
    )
  }

  async deleteTask(id: string): Promise<void> {
    this.runQuery('DELETE FROM tasks WHERE id = ?', [id])
  }

  async clearCompletedTasks(): Promise<void> {
    this.runQuery("DELETE FROM tasks WHERE status IN ('completed', 'failed', 'cancelled')")
  }

  private parseTaskRow(row: any): Task {
    return {
      id: row.id,
      prompt: row.prompt,
      title: row.title,
      folders: JSON.parse(row.folders || '[]'),
      priority: row.priority,
      status: row.status,
      plan: row.plan ? JSON.parse(row.plan) : undefined,
      result: row.result ? JSON.parse(row.result) : undefined,
      sessionId: row.session_id || undefined,
      error: row.error || undefined,
      progress: row.progress || 0,
      createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
      startedAt: row.started_at ? new Date(row.started_at).getTime() : undefined,
      completedAt: row.completed_at ? new Date(row.completed_at).getTime() : undefined,
      pausedAt: row.paused_at ? new Date(row.paused_at).getTime() : undefined
    }
  }

  // Configurable Agent operations
  async saveConfigurableAgent(agent: ConfigurableAgent): Promise<void> {
    this.runQuery(
      `INSERT OR REPLACE INTO configurable_agents (
        id, name, description, icon, category, config, tools, permissions,
        status, is_builtin, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [
        agent.id,
        agent.name,
        agent.description,
        agent.icon,
        agent.category,
        JSON.stringify(agent.config),
        JSON.stringify(agent.tools),
        JSON.stringify(agent.permissions),
        agent.status,
        agent.is_builtin ? 1 : 0
      ]
    )
  }

  async getConfigurableAgents(): Promise<ConfigurableAgent[]> {
    const rows = this.getAll('SELECT * FROM configurable_agents ORDER BY name')
    return rows.map((row) => this.parseConfigurableAgentRow(row))
  }

  async getConfigurableAgent(id: string): Promise<ConfigurableAgent | null> {
    const row = this.getOne('SELECT * FROM configurable_agents WHERE id = ?', [id])
    return row ? this.parseConfigurableAgentRow(row) : null
  }

  async getActiveConfigurableAgents(): Promise<ConfigurableAgent[]> {
    const rows = this.getAll("SELECT * FROM configurable_agents WHERE status = 'active' ORDER BY name")
    return rows.map((row) => this.parseConfigurableAgentRow(row))
  }

  async getConfigurableAgentsByCategory(category: AgentCategory): Promise<ConfigurableAgent[]> {
    const rows = this.getAll('SELECT * FROM configurable_agents WHERE category = ? ORDER BY name', [category])
    return rows.map((row) => this.parseConfigurableAgentRow(row))
  }

  async updateConfigurableAgentStatus(id: string, status: 'active' | 'inactive'): Promise<void> {
    this.runQuery(
      "UPDATE configurable_agents SET status = ?, updated_at = datetime('now') WHERE id = ?",
      [status, id]
    )
  }

  async deleteConfigurableAgent(id: string): Promise<void> {
    this.runQuery('DELETE FROM configurable_agents WHERE id = ?', [id])
  }

  private parseConfigurableAgentRow(row: any): ConfigurableAgent {
    return {
      id: row.id,
      name: row.name,
      description: row.description || '',
      icon: row.icon || 'smart_toy',
      category: row.category || 'custom',
      config: JSON.parse(row.config || '{}'),
      tools: JSON.parse(row.tools || '{"enabled":[],"disabled":[]}'),
      permissions: JSON.parse(row.permissions || '{}'),
      status: row.status || 'active',
      is_builtin: Boolean(row.is_builtin),
      created_at: row.created_at,
      updated_at: row.updated_at
    }
  }

  close(): void {
    if (this.db) {
      this.save()
      this.db.close()
      this.db = null
    }
  }
}
