import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import * as path from "path";
import { join, basename } from "path";
import { electronApp, optimizer, is } from "@electron-toolkit/utils";
import Docker from "dockerode";
import initSqlJs from "sql.js";
import * as fs$1 from "fs";
import { existsSync, readFileSync, writeFileSync } from "fs";
import { createOpencodeClient } from "@opencode-ai/sdk";
import { spawn } from "child_process";
import { EventEmitter } from "events";
import * as net from "net";
import * as os from "os";
import * as fs from "fs/promises";
import { randomUUID } from "crypto";
import __cjs_url__ from "node:url";
import __cjs_path__ from "node:path";
import __cjs_mod__ from "node:module";
const __filename = __cjs_url__.fileURLToPath(import.meta.url);
const __dirname = __cjs_path__.dirname(__filename);
const require2 = __cjs_mod__.createRequire(import.meta.url);
const docker = new Docker();
const CONTAINER_NAME = "legal-cowork-sandbox";
const IMAGE_NAME = "legal-cowork:latest";
class DockerController {
  container = null;
  mountedFolders = [];
  currentProjectPath = null;
  async checkDocker() {
    try {
      await docker.ping();
      return true;
    } catch {
      return false;
    }
  }
  async buildImage() {
    const dockerfilePath = app.isPackaged ? join(process.resourcesPath, "docker") : join(__dirname, "../../docker");
    const stream = await docker.buildImage(
      {
        context: dockerfilePath,
        src: ["Dockerfile", "entrypoint.sh"]
      },
      { t: IMAGE_NAME }
    );
    await new Promise((resolve, reject) => {
      docker.modem.followProgress(
        stream,
        (err) => {
          if (err) reject(err);
          else resolve();
        },
        (event) => {
          if (event.stream) {
            console.log(event.stream.trim());
          }
        }
      );
    });
  }
  /**
   * Start container with project path and optional additional folder mounts
   */
  async startContainer(projectPath, envVars = {}, additionalFolders = []) {
    const outputPath = join(app.getPath("userData"), "output");
    this.currentProjectPath = projectPath;
    try {
      const existing = docker.getContainer(CONTAINER_NAME);
      const info2 = await existing.inspect();
      if (info2.State.Running) {
        this.container = existing;
        const port = info2.NetworkSettings.Ports["4096/tcp"]?.[0]?.HostPort;
        return port || "4096";
      }
      await existing.remove();
    } catch {
    }
    const images = await docker.listImages();
    const hasImage = images.some((img) => img.RepoTags?.includes(IMAGE_NAME));
    if (!hasImage) {
      console.log("Building Docker image...");
      await this.buildImage();
    }
    const envArray = Object.entries(envVars).map(([key, value]) => `${key}=${value}`);
    const binds = this.buildMountBindings(projectPath, outputPath, additionalFolders);
    this.mountedFolders = additionalFolders;
    console.log("[Docker] Mount bindings:", binds);
    this.container = await docker.createContainer({
      Image: IMAGE_NAME,
      name: CONTAINER_NAME,
      ExposedPorts: { "4096/tcp": {} },
      Env: envArray,
      HostConfig: {
        PortBindings: {
          "4096/tcp": [{ HostPort: "0" }]
          // Random available port
        },
        Binds: binds,
        Memory: 4 * 1024 * 1024 * 1024,
        // 4GB
        CpuQuota: 2e5,
        // 2 CPU cores
        NetworkMode: "bridge",
        SecurityOpt: ["no-new-privileges"]
      }
    });
    await this.container.start();
    await this.waitForServer();
    const info = await this.container.inspect();
    return info.NetworkSettings.Ports["4096/tcp"]?.[0]?.HostPort || "4096";
  }
  /**
   * Build mount bindings array for Docker container
   */
  buildMountBindings(projectPath, outputPath, additionalFolders) {
    const binds = [
      `${projectPath}:/workspace:rw`,
      `${outputPath}:/output:rw`
    ];
    const usedNames = /* @__PURE__ */ new Set();
    for (const folder of additionalFolders) {
      if (folder.path === projectPath) continue;
      let containerPath = folder.containerPath;
      if (!containerPath) {
        let baseName = this.sanitizeFolderName(basename(folder.path));
        let name = baseName;
        let counter = 1;
        while (usedNames.has(name)) {
          name = `${baseName}-${counter}`;
          counter++;
        }
        usedNames.add(name);
        containerPath = `/mnt/${name}`;
      }
      const mode = folder.accessLevel === "read" ? "ro" : "rw";
      binds.push(`${folder.path}:${containerPath}:${mode}`);
      console.log(`[Docker] Mounting ${folder.path} to ${containerPath} (${mode})`);
    }
    return binds;
  }
  /**
   * Sanitize folder name for use in container path
   */
  sanitizeFolderName(name) {
    return name.toLowerCase().replace(/[^a-z0-9-_]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "folder";
  }
  /**
   * Restart container with updated folder mounts
   * This is called when permissions change
   */
  async restartWithNewMounts(newFolders) {
    if (!this.currentProjectPath) {
      console.error("[Docker] Cannot restart: no project path stored");
      return null;
    }
    if (this.areMountsEqual(this.mountedFolders, newFolders)) {
      console.log("[Docker] Mounts unchanged, no restart needed");
      return null;
    }
    console.log("[Docker] Restarting container with new folder mounts...");
    let currentEnv = [];
    if (this.container) {
      try {
        const info = await this.container.inspect();
        currentEnv = info.Config.Env || [];
      } catch (error) {
        console.error("[Docker] Failed to get current env:", error);
      }
    }
    await this.stopContainer();
    await new Promise((resolve) => setTimeout(resolve, 1e3));
    const envVars = {};
    for (const env of currentEnv) {
      const [key, ...valueParts] = env.split("=");
      if (key) {
        envVars[key] = valueParts.join("=");
      }
    }
    return this.startContainer(this.currentProjectPath, envVars, newFolders);
  }
  /**
   * Check if two mount configurations are equal
   */
  areMountsEqual(a, b) {
    if (a.length !== b.length) return false;
    const sortedA = [...a].sort((x, y) => x.path.localeCompare(y.path));
    const sortedB = [...b].sort((x, y) => x.path.localeCompare(y.path));
    for (let i = 0; i < sortedA.length; i++) {
      if (sortedA[i].path !== sortedB[i].path || sortedA[i].accessLevel !== sortedB[i].accessLevel) {
        return false;
      }
    }
    return true;
  }
  /**
   * Get currently mounted folders
   */
  getMountedFolders() {
    return [...this.mountedFolders];
  }
  /**
   * Get current project path
   */
  getProjectPath() {
    return this.currentProjectPath;
  }
  async waitForServer(maxAttempts = 30) {
    for (let i = 0; i < maxAttempts; i++) {
      try {
        const info = await this.container.inspect();
        const port = info.NetworkSettings.Ports["4096/tcp"]?.[0]?.HostPort;
        const response = await fetch(`http://localhost:${port}/config/providers`);
        if (response.ok) {
          console.log("OpenCode server is ready");
          return;
        }
      } catch {
      }
      await new Promise((resolve) => setTimeout(resolve, 1e3));
    }
    throw new Error("OpenCode server failed to start");
  }
  async stopContainer() {
    if (this.container) {
      try {
        await this.container.stop();
        await this.container.remove();
      } catch {
      }
      this.container = null;
    }
    this.mountedFolders = [];
  }
  async getStatus() {
    try {
      const container = docker.getContainer(CONTAINER_NAME);
      const info = await container.inspect();
      return info.State.Running ? "running" : "stopped";
    } catch {
      return "not_found";
    }
  }
  async exec(command) {
    if (!this.container) {
      throw new Error("Container not running");
    }
    const exec = await this.container.exec({
      Cmd: command,
      AttachStdout: true,
      AttachStderr: true
    });
    const stream = await exec.start({ Detach: false });
    return new Promise((resolve, reject) => {
      let output = "";
      stream.on("data", (chunk) => {
        output += chunk.toString();
      });
      stream.on("end", () => resolve(output));
      stream.on("error", reject);
    });
  }
}
class DatabaseService {
  db = null;
  dbPath = "";
  async initialize() {
    const SQL = await initSqlJs();
    this.dbPath = join(app.getPath("userData"), "legal-cowork.db");
    if (existsSync(this.dbPath)) {
      const buffer = readFileSync(this.dbPath);
      this.db = new SQL.Database(buffer);
    } else {
      this.db = new SQL.Database();
    }
    this.createTables();
    this.save();
    await this.seedBuiltinSkills();
  }
  async seedBuiltinSkills() {
    console.log("[Database] Skills table ready. Add skills from presets.");
  }
  save() {
    if (this.db) {
      const data = this.db.export();
      const buffer = Buffer.from(data);
      writeFileSync(this.dbPath, buffer);
    }
  }
  createTables() {
    this.db.run(`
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
    `);
    this.runMigrations();
  }
  runMigrations() {
    try {
      const columns = this.getAll("PRAGMA table_info(todos)");
      const hasActiveForm = columns.some((col) => col.name === "active_form");
      if (!hasActiveForm) {
        this.db.run("ALTER TABLE todos ADD COLUMN active_form TEXT");
        this.save();
        console.log("[Database] Migration: Added active_form column to todos table");
      }
    } catch (error) {
      console.error("[Database] Migration error:", error);
    }
  }
  runQuery(sql, params = []) {
    this.db.run(sql, params);
    this.save();
  }
  getAll(sql, params = []) {
    const stmt = this.db.prepare(sql);
    if (params.length > 0) {
      stmt.bind(params);
    }
    const results = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      results.push(row);
    }
    stmt.free();
    return results;
  }
  getOne(sql, params = []) {
    const results = this.getAll(sql, params);
    return results.length > 0 ? results[0] : null;
  }
  // Session operations
  async saveSession(session) {
    this.runQuery(
      `INSERT OR REPLACE INTO sessions (id, title, project_path, parent_id, status, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))`,
      [
        session.id ?? null,
        session.title ?? null,
        session.project_path ?? null,
        session.parent_id ?? null,
        session.status || "idle"
      ]
    );
  }
  async getSessions() {
    return this.getAll("SELECT * FROM sessions ORDER BY updated_at DESC");
  }
  async getSession(id) {
    return this.getOne("SELECT * FROM sessions WHERE id = ?", [id]);
  }
  async updateSessionStatus(id, status) {
    this.runQuery("UPDATE sessions SET status = ?, updated_at = datetime('now') WHERE id = ?", [status, id]);
  }
  async deleteSession(id) {
    this.runQuery("DELETE FROM sessions WHERE id = ?", [id]);
  }
  // Skill operations
  async saveSkill(skill) {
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
        skill.category || "general",
        skill.status || "draft",
        skill.is_builtin ? 1 : 0
      ]
    );
  }
  async getSkills() {
    const rows = this.getAll("SELECT * FROM skills ORDER BY name");
    return rows.map((row) => ({
      ...row,
      triggers: JSON.parse(row.triggers || "{}"),
      resources: JSON.parse(row.resources || "{}"),
      is_builtin: Boolean(row.is_builtin)
    }));
  }
  async getActiveSkills() {
    const rows = this.getAll("SELECT * FROM skills WHERE status = 'active' ORDER BY name");
    return rows.map((row) => ({
      ...row,
      triggers: JSON.parse(row.triggers || "{}"),
      resources: JSON.parse(row.resources || "{}"),
      is_builtin: Boolean(row.is_builtin)
    }));
  }
  async deleteSkill(id) {
    this.runQuery("DELETE FROM skills WHERE id = ?", [id]);
  }
  // File change operations
  async saveFileChange(change) {
    this.runQuery(
      `INSERT INTO file_changes (session_id, file_path, change_type, snapshot)
       VALUES (?, ?, ?, ?)`,
      [change.session_id, change.file_path, change.change_type, change.snapshot]
    );
  }
  async getFileChanges(sessionId) {
    return this.getAll(
      "SELECT * FROM file_changes WHERE session_id = ? ORDER BY created_at DESC",
      [sessionId]
    );
  }
  // Tool call operations
  async saveToolCall(toolCall) {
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
    );
  }
  async getToolCalls(sessionId) {
    const rows = this.getAll("SELECT * FROM tool_calls WHERE session_id = ? ORDER BY created_at DESC", [sessionId]);
    return rows.map((row) => ({
      ...row,
      input: JSON.parse(row.input || "{}"),
      output: JSON.parse(row.output || "{}")
    }));
  }
  // Artifact operations
  async saveArtifact(artifact) {
    this.runQuery(
      `INSERT INTO artifacts (session_id, file_path, mime_type, preview_data)
       VALUES (?, ?, ?, ?)`,
      [artifact.session_id, artifact.file_path, artifact.mime_type, artifact.preview_data]
    );
    const result = this.getOne("SELECT last_insert_rowid() as id");
    return result?.id || 0;
  }
  async getArtifacts(sessionId) {
    return this.getAll("SELECT * FROM artifacts WHERE session_id = ? ORDER BY created_at DESC", [
      sessionId
    ]);
  }
  // Message operations
  async saveMessage(message) {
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
    );
  }
  async getMessages(sessionId) {
    return this.getAll(
      "SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC",
      [sessionId]
    );
  }
  async deleteMessage(id) {
    this.runQuery("DELETE FROM messages WHERE id = ?", [id]);
  }
  // Todo operations
  async saveTodo(todo) {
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
    );
  }
  async saveTodos(sessionId, todos) {
    this.runQuery("DELETE FROM todos WHERE session_id = ?", [sessionId]);
    for (let i = 0; i < todos.length; i++) {
      const todo = todos[i];
      const id = todo.id || `todo-${sessionId}-${i}`;
      this.runQuery(
        `INSERT INTO todos (id, session_id, content, active_form, status, priority, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
        [id, sessionId, todo.content, todo.activeForm ?? null, todo.status, todo.priority ?? null]
      );
    }
  }
  async getTodos(sessionId) {
    return this.getAll(
      "SELECT * FROM todos WHERE session_id = ? ORDER BY created_at ASC",
      [sessionId]
    );
  }
  async deleteTodo(id) {
    this.runQuery("DELETE FROM todos WHERE id = ?", [id]);
  }
  // Connector operations
  async saveConnector(connector) {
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
    );
  }
  async getConnectors() {
    const rows = this.getAll("SELECT * FROM connectors ORDER BY name");
    return rows.map((row) => ({
      ...row,
      config: JSON.parse(row.config || "{}"),
      enabled: Boolean(row.enabled),
      is_premium: Boolean(row.is_premium)
    }));
  }
  async deleteConnector(id) {
    this.runQuery("DELETE FROM connectors WHERE id = ?", [id]);
  }
  // API Key operations (stored as encrypted JSON in a settings table)
  async getApiKeys() {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      )
    `);
    const apiKeysRow = this.getOne("SELECT value FROM settings WHERE key = 'api_keys'");
    const baseUrlsRow = this.getOne("SELECT value FROM settings WHERE key = 'base_urls'");
    return {
      apiKeys: apiKeysRow ? JSON.parse(apiKeysRow.value) : {},
      baseUrls: baseUrlsRow ? JSON.parse(baseUrlsRow.value) : {}
    };
  }
  async saveApiKeys(apiKeys, baseUrls) {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      )
    `);
    this.runQuery(
      "INSERT OR REPLACE INTO settings (key, value) VALUES ('api_keys', ?)",
      [JSON.stringify(apiKeys)]
    );
    this.runQuery(
      "INSERT OR REPLACE INTO settings (key, value) VALUES ('base_urls', ?)",
      [JSON.stringify(baseUrls)]
    );
  }
  // Get environment variables for Docker
  async getDockerEnvVars() {
    const { apiKeys, baseUrls } = await this.getApiKeys();
    const env = {};
    const keyMapping = {
      google: "GOOGLE_GENERATIVE_AI_API_KEY",
      openai: "OPENAI_API_KEY",
      anthropic: "ANTHROPIC_API_KEY",
      "openai-compatible": "OPENAI_COMPATIBLE_API_KEY"
    };
    for (const [providerId, apiKey] of Object.entries(apiKeys)) {
      if (apiKey && keyMapping[providerId]) {
        env[keyMapping[providerId]] = apiKey;
      }
    }
    if (baseUrls["openai-compatible"]) {
      env["OPENAI_COMPATIBLE_BASE_URL"] = baseUrls["openai-compatible"];
    }
    return env;
  }
  // MCP Server operations
  async saveMCPServer(server) {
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
    );
  }
  async getMCPServers() {
    const rows = this.getAll("SELECT * FROM mcp_servers ORDER BY name");
    return rows.map((row) => this.parseMCPServerRow(row));
  }
  async getMCPServer(id) {
    const row = this.getOne("SELECT * FROM mcp_servers WHERE id = ?", [id]);
    return row ? this.parseMCPServerRow(row) : null;
  }
  async getMCPServerByPort(port) {
    const row = this.getOne("SELECT * FROM mcp_servers WHERE assigned_port = ?", [port]);
    return row ? this.parseMCPServerRow(row) : null;
  }
  async getEnabledMCPServers() {
    const rows = this.getAll("SELECT * FROM mcp_servers WHERE enabled = 1 ORDER BY name");
    return rows.map((row) => this.parseMCPServerRow(row));
  }
  async getAutoStartMCPServers() {
    const rows = this.getAll("SELECT * FROM mcp_servers WHERE enabled = 1 AND auto_start = 1 ORDER BY name");
    return rows.map((row) => this.parseMCPServerRow(row));
  }
  async deleteMCPServer(id) {
    this.runQuery("DELETE FROM mcp_servers WHERE id = ?", [id]);
  }
  async updateMCPServerEnabled(id, enabled) {
    this.runQuery(
      "UPDATE mcp_servers SET enabled = ?, updated_at = datetime('now') WHERE id = ?",
      [enabled ? 1 : 0, id]
    );
  }
  async updateMCPServerPort(id, port) {
    this.runQuery(
      "UPDATE mcp_servers SET assigned_port = ?, updated_at = datetime('now') WHERE id = ?",
      [port, id]
    );
  }
  parseMCPServerRow(row) {
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      runMode: row.run_mode,
      command: row.command ? JSON.parse(row.command) : void 0,
      args: row.args ? JSON.parse(row.args) : void 0,
      environment: row.environment ? JSON.parse(row.environment) : void 0,
      remoteUrl: row.remote_url || void 0,
      remoteHeaders: row.remote_headers ? JSON.parse(row.remote_headers) : void 0,
      assignedPort: row.assigned_port || void 0,
      enabled: Boolean(row.enabled),
      autoStart: Boolean(row.auto_start),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }
  // Task operations
  async saveTask(task) {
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
        task.createdAt ? new Date(task.createdAt).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
        task.startedAt ? new Date(task.startedAt).toISOString() : null,
        task.completedAt ? new Date(task.completedAt).toISOString() : null,
        task.pausedAt ? new Date(task.pausedAt).toISOString() : null
      ]
    );
  }
  async getTasks() {
    const rows = this.getAll("SELECT * FROM tasks ORDER BY created_at DESC");
    return rows.map((row) => this.parseTaskRow(row));
  }
  async getTask(id) {
    const row = this.getOne("SELECT * FROM tasks WHERE id = ?", [id]);
    return row ? this.parseTaskRow(row) : null;
  }
  async getTasksByStatus(status) {
    const rows = this.getAll("SELECT * FROM tasks WHERE status = ? ORDER BY created_at DESC", [status]);
    return rows.map((row) => this.parseTaskRow(row));
  }
  async getQueuedTasks() {
    const rows = this.getAll(
      "SELECT * FROM tasks WHERE status IN ('queued', 'approved') ORDER BY CASE priority WHEN 'high' THEN 1 WHEN 'normal' THEN 2 WHEN 'low' THEN 3 END, created_at ASC"
    );
    return rows.map((row) => this.parseTaskRow(row));
  }
  async updateTaskStatus(id, status, error) {
    if (error) {
      this.runQuery(
        "UPDATE tasks SET status = ?, error = ? WHERE id = ?",
        [status, error, id]
      );
    } else {
      this.runQuery(
        "UPDATE tasks SET status = ? WHERE id = ?",
        [status, id]
      );
    }
  }
  async updateTaskProgress(id, progress) {
    this.runQuery(
      "UPDATE tasks SET progress = ? WHERE id = ?",
      [progress, id]
    );
  }
  async deleteTask(id) {
    this.runQuery("DELETE FROM tasks WHERE id = ?", [id]);
  }
  async clearCompletedTasks() {
    this.runQuery("DELETE FROM tasks WHERE status IN ('completed', 'failed', 'cancelled')");
  }
  parseTaskRow(row) {
    return {
      id: row.id,
      prompt: row.prompt,
      title: row.title,
      folders: JSON.parse(row.folders || "[]"),
      priority: row.priority,
      status: row.status,
      plan: row.plan ? JSON.parse(row.plan) : void 0,
      result: row.result ? JSON.parse(row.result) : void 0,
      sessionId: row.session_id || void 0,
      error: row.error || void 0,
      progress: row.progress || 0,
      createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
      startedAt: row.started_at ? new Date(row.started_at).getTime() : void 0,
      completedAt: row.completed_at ? new Date(row.completed_at).getTime() : void 0,
      pausedAt: row.paused_at ? new Date(row.paused_at).getTime() : void 0
    };
  }
  // Configurable Agent operations
  async saveConfigurableAgent(agent) {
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
    );
  }
  async getConfigurableAgents() {
    const rows = this.getAll("SELECT * FROM configurable_agents ORDER BY name");
    return rows.map((row) => this.parseConfigurableAgentRow(row));
  }
  async getConfigurableAgent(id) {
    const row = this.getOne("SELECT * FROM configurable_agents WHERE id = ?", [id]);
    return row ? this.parseConfigurableAgentRow(row) : null;
  }
  async getActiveConfigurableAgents() {
    const rows = this.getAll("SELECT * FROM configurable_agents WHERE status = 'active' ORDER BY name");
    return rows.map((row) => this.parseConfigurableAgentRow(row));
  }
  async getConfigurableAgentsByCategory(category) {
    const rows = this.getAll("SELECT * FROM configurable_agents WHERE category = ? ORDER BY name", [category]);
    return rows.map((row) => this.parseConfigurableAgentRow(row));
  }
  async updateConfigurableAgentStatus(id, status) {
    this.runQuery(
      "UPDATE configurable_agents SET status = ?, updated_at = datetime('now') WHERE id = ?",
      [status, id]
    );
  }
  async deleteConfigurableAgent(id) {
    this.runQuery("DELETE FROM configurable_agents WHERE id = ?", [id]);
  }
  parseConfigurableAgentRow(row) {
    return {
      id: row.id,
      name: row.name,
      description: row.description || "",
      icon: row.icon || "smart_toy",
      category: row.category || "custom",
      config: JSON.parse(row.config || "{}"),
      tools: JSON.parse(row.tools || '{"enabled":[],"disabled":[]}'),
      permissions: JSON.parse(row.permissions || "{}"),
      status: row.status || "active",
      is_builtin: Boolean(row.is_builtin),
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }
  close() {
    if (this.db) {
      this.save();
      this.db.close();
      this.db = null;
    }
  }
}
class OpenCodeService {
  client;
  constructor(serverUrl) {
    this.client = createOpencodeClient({
      baseUrl: serverUrl,
      throwOnError: false
    });
  }
  async createSession(title) {
    const result = await this.client.session.create({
      body: { title: title || "New Task" }
    });
    if (result.error) {
      throw new Error(`Failed to create session: ${JSON.stringify(result.error)}`);
    }
    return result.data;
  }
  async listSessions() {
    const result = await this.client.session.list();
    if (result.error) {
      throw new Error(`Failed to list sessions: ${JSON.stringify(result.error)}`);
    }
    return result.data || [];
  }
  async getSession(sessionId) {
    const result = await this.client.session.get({
      path: { id: sessionId }
    });
    if (result.error) {
      throw new Error(`Failed to get session: ${JSON.stringify(result.error)}`);
    }
    return result.data;
  }
  async sendMessage(sessionId, message, modelId, providerId, systemPrompt) {
    const body = {
      model: {
        providerID: providerId,
        modelID: modelId
      },
      parts: [{ type: "text", text: message }]
    };
    if (systemPrompt) {
      body.system = systemPrompt;
    }
    const result = await this.client.session.prompt({
      path: { id: sessionId },
      body
    });
    if (result.error) {
      throw new Error(`Failed to send message: ${JSON.stringify(result.error)}`);
    }
  }
  async injectContext(sessionId, context) {
    const result = await this.client.session.prompt({
      path: { id: sessionId },
      body: {
        parts: [{ type: "text", text: context }],
        noReply: true
      }
    });
    if (result.error) {
      throw new Error(`Failed to inject context: ${JSON.stringify(result.error)}`);
    }
  }
  async getMessages(sessionId) {
    const result = await this.client.session.messages({
      path: { id: sessionId }
    });
    if (result.error) {
      throw new Error(`Failed to get messages: ${JSON.stringify(result.error)}`);
    }
    return result.data || [];
  }
  async abortSession(sessionId) {
    const result = await this.client.session.abort({
      path: { id: sessionId }
    });
    if (result.error) {
      throw new Error(`Failed to abort session: ${JSON.stringify(result.error)}`);
    }
  }
  async deleteSession(sessionId) {
    const result = await this.client.session.delete({
      path: { id: sessionId }
    });
    if (result.error) {
      throw new Error(`Failed to delete session: ${JSON.stringify(result.error)}`);
    }
  }
  async getProviders() {
    const result = await this.client.config.providers();
    if (result.error) {
      throw new Error(`Failed to get providers: ${JSON.stringify(result.error)}`);
    }
    return result.data;
  }
  async setAuth(providerId, apiKey, baseUrl) {
    const body = { type: "api", key: apiKey };
    if (baseUrl) {
      body.baseURL = baseUrl;
    }
    const result = await this.client.auth.set({
      path: { id: providerId },
      body
    });
    if (result.error) {
      throw new Error(`Failed to set auth: ${JSON.stringify(result.error)}`);
    }
  }
  async testConnection() {
    try {
      const result = await this.client.config.providers();
      return !result.error;
    } catch {
      return false;
    }
  }
  async searchFiles(query, type = "file") {
    const result = await this.client.find.files({
      query: { query, type }
    });
    if (result.error) {
      throw new Error(`Failed to search files: ${JSON.stringify(result.error)}`);
    }
    return result.data || [];
  }
  async readFile(path2) {
    const result = await this.client.file.read({
      query: { path: path2 }
    });
    if (result.error) {
      throw new Error(`Failed to read file: ${JSON.stringify(result.error)}`);
    }
    return result.data?.content || "";
  }
  async getFileStatus() {
    const result = await this.client.file.status({});
    if (result.error) {
      throw new Error(`Failed to get file status: ${JSON.stringify(result.error)}`);
    }
    return result.data || [];
  }
  // Question API methods for interactive tool questions
  async listQuestions() {
    const result = await this.client.question.list();
    if (result.error) {
      throw new Error(`Failed to list questions: ${JSON.stringify(result.error)}`);
    }
    return result.data || [];
  }
  async replyQuestion(requestId, answers) {
    const result = await this.client.question.reply({
      path: { requestID: requestId },
      body: { answers }
    });
    if (result.error) {
      console.error("[OpenCodeService] Question reply error:", result.error);
      throw new Error(`Failed to reply to question: ${JSON.stringify(result.error)}`);
    }
    console.log("[OpenCodeService] Question reply success:", result.data);
    return result.data === true;
  }
  async rejectQuestion(requestId) {
    const result = await this.client.question.reject({
      path: { requestID: requestId }
    });
    if (result.error) {
      throw new Error(`Failed to reject question: ${JSON.stringify(result.error)}`);
    }
    return result.data === true;
  }
  // MCP API methods
  async getMCPStatus() {
    try {
      const result = await this.client.mcp.status();
      if (result.error) {
        console.warn("Failed to get MCP status:", result.error);
        return [];
      }
      console.log("MCP status:", JSON.stringify(result.data, null, 2));
      return result.data || [];
    } catch (error) {
      console.warn("Failed to get MCP status:", error);
      return [];
    }
  }
  async addMCPServer(name, config) {
    try {
      console.log("Adding MCP server:", name, JSON.stringify(config, null, 2));
      const result = await this.client.mcp.add({
        body: {
          name,
          config
        }
      });
      if (result.error) {
        console.error("Failed to add MCP server:", result.error);
        return false;
      }
      console.log("MCP server added successfully:", name);
      const connectResult = await this.connectMCPServer(name);
      console.log("MCP server connect result:", connectResult);
      return true;
    } catch (error) {
      console.error("Failed to add MCP server:", error);
      return false;
    }
  }
  async connectMCPServer(name) {
    try {
      const result = await this.client.mcp.connect({
        path: { name }
      });
      if (result.error) {
        console.error("Failed to connect MCP server:", result.error);
        return false;
      }
      return true;
    } catch (error) {
      console.error("Failed to connect MCP server:", error);
      return false;
    }
  }
  async disconnectMCPServer(name) {
    try {
      const result = await this.client.mcp.disconnect({
        path: { name }
      });
      if (result.error) {
        console.error("Failed to disconnect MCP server:", result.error);
        return false;
      }
      return true;
    } catch (error) {
      console.error("Failed to disconnect MCP server:", error);
      return false;
    }
  }
  // Legacy config-based MCP methods (for backward compatibility)
  async getMCPConfig() {
    try {
      const result = await this.client.config.get();
      if (result.error) {
        console.warn("Failed to get MCP config:", result.error);
        return null;
      }
      return result.data?.mcp || null;
    } catch (error) {
      console.warn("Failed to get MCP config:", error);
      return null;
    }
  }
  async updateMCPConfig(mcp) {
    const result = await this.client.config.update({
      body: { mcp }
    });
    if (result.error) {
      throw new Error(`Failed to update MCP config: ${JSON.stringify(result.error)}`);
    }
  }
}
class EventStreamService {
  client;
  abortController = null;
  isSubscribed = false;
  constructor(serverUrl) {
    this.client = createOpencodeClient({
      baseUrl: serverUrl,
      throwOnError: false
    });
  }
  async subscribe(handler) {
    if (this.isSubscribed) {
      console.warn("Already subscribed to event stream");
      return;
    }
    this.abortController = new AbortController();
    this.isSubscribed = true;
    console.log("[EventStream] Starting subscription...");
    try {
      const result = await this.client.event.subscribe();
      console.log("[EventStream] Subscribe result:", typeof result, Object.keys(result || {}));
      if (!result || !result.stream) {
        console.error("[EventStream] No stream in result:", result);
        return;
      }
      console.log("[EventStream] Starting to iterate stream...");
      for await (const event of result.stream) {
        if (!this.isSubscribed) break;
        console.log("[EventStream] Event received:", event.type);
        handler(event);
      }
      console.log("[EventStream] Stream ended");
    } catch (error) {
      console.error("[EventStream] Error:", error);
      if (this.isSubscribed) {
        console.log("[EventStream] Reconnecting in 5s...");
        setTimeout(() => {
          if (this.isSubscribed) {
            this.subscribe(handler);
          }
        }, 5e3);
      }
    }
  }
  unsubscribe() {
    this.isSubscribed = false;
    this.abortController?.abort();
    this.abortController = null;
  }
}
const PRESETS = {
  playwright: {
    type: "playwright",
    name: "Playwright",
    command: ["npx", "-y", "@playwright/mcp@latest"],
    defaultArgs: ["--host", "0.0.0.0", "--allowed-hosts", "*"],
    portOffset: 0,
    sseEndpoint: "/sse"
  },
  puppeteer: {
    type: "puppeteer",
    name: "Puppeteer",
    command: ["npx", "-y", "@anthropic-ai/mcp-server-puppeteer"],
    defaultArgs: ["--host", "0.0.0.0"],
    portOffset: 1,
    sseEndpoint: "/sse"
  },
  filesystem: {
    type: "filesystem",
    name: "Filesystem",
    command: ["npx", "-y", "@anthropic-ai/mcp-server-filesystem"],
    defaultArgs: [],
    portOffset: 2,
    sseEndpoint: "/sse"
  },
  custom: {
    type: "custom",
    name: "Custom",
    command: [],
    defaultArgs: [],
    portOffset: 10,
    sseEndpoint: "/sse"
  }
};
const BASE_PORT = 3100;
class MCPManager extends EventEmitter {
  processes = /* @__PURE__ */ new Map();
  openCodePort = null;
  hostIP = "";
  database;
  docker = null;
  reconnectInterval = null;
  initialized = false;
  startingServers = /* @__PURE__ */ new Set();
  // 防止并发启动同一服务器
  projectPath = "";
  // 项目路径，用于访问配置文件
  constructor(database2, docker2) {
    super();
    this.database = database2;
    this.docker = docker2 || null;
  }
  // ========== 生命周期 ==========
  /**
   * 初始化管理器
   */
  async initialize() {
    if (this.initialized) return;
    console.log("[MCPManager] 初始化...");
    this.hostIP = await this.getHostIP();
    console.log(`[MCPManager] 宿主机 IP: ${this.hostIP}`);
    this.initialized = true;
    console.log("[MCPManager] 初始化完成");
  }
  /**
   * Docker 启动后调用
   */
  async onDockerStarted(openCodePort, projectPath) {
    console.log(`[MCPManager] Docker 已启动，OpenCode 端口: ${openCodePort}`);
    this.openCodePort = openCodePort;
    this.projectPath = projectPath;
    this.hostIP = await this.getHostIP();
    this.startAutoReconnect();
    const configs = await this.database.getMCPServers();
    for (const config of configs) {
      if (!config.enabled || !config.autoStart) continue;
      try {
        const runtime = this.processes.get(config.id)?.runtime;
        if (runtime?.status === "running") {
          console.log(`[MCPManager] ${config.name} 已在运行，重新注册到 OpenCode`);
          await this.registerToOpenCode(config);
        } else {
          console.log(`[MCPManager] 启动 ${config.name}...`);
          await this.startServer(config.id);
        }
      } catch (error) {
        console.error(`[MCPManager] 启动 ${config.name} 失败:`, error);
      }
    }
  }
  /**
   * Docker 停止前调用
   */
  async onDockerStopping() {
    console.log("[MCPManager] Docker 正在停止，清理 MCP 连接...");
    this.openCodePort = null;
    if (this.reconnectInterval) {
      clearInterval(this.reconnectInterval);
      this.reconnectInterval = null;
    }
    for (const [id, proc] of this.processes) {
      proc.runtime.connectedToOpenCode = false;
      this.emit("status-changed", id, proc.runtime);
    }
  }
  /**
   * 关闭管理器（应用退出时调用）
   */
  async shutdown() {
    console.log("[MCPManager] 关闭管理器...");
    if (this.reconnectInterval) {
      clearInterval(this.reconnectInterval);
      this.reconnectInterval = null;
    }
    for (const [, proc] of this.processes) {
      proc.intentionallyStopped = true;
    }
    const ids = Array.from(this.processes.keys());
    for (const id of ids) {
      try {
        await this.stopServer(id);
      } catch (error) {
        console.error(`[MCPManager] 停止 ${id} 失败:`, error);
      }
    }
    console.log("[MCPManager] 管理器已关闭");
  }
  // ========== MCP 管理 ==========
  /**
   * 添加 MCP 服务器配置
   */
  async addServer(config) {
    const id = config.id || crypto.randomUUID();
    const type = config.type || "custom";
    const preset = PRESETS[type];
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const port = config.assignedPort || await this.allocatePort(type);
    const fullConfig = {
      id,
      name: config.name || preset?.name || "Custom MCP",
      type,
      runMode: config.runMode || "local",
      command: config.command || preset?.command || [],
      args: config.args || preset?.defaultArgs || [],
      environment: config.environment || {},
      remoteUrl: config.remoteUrl,
      remoteHeaders: config.remoteHeaders,
      assignedPort: port,
      enabled: config.enabled ?? true,
      autoStart: config.autoStart ?? true,
      createdAt: config.createdAt || now,
      updatedAt: now
    };
    await this.database.saveMCPServer(fullConfig);
    console.log(`[MCPManager] 添加 MCP 服务器: ${fullConfig.name} (端口: ${port})`);
    return fullConfig;
  }
  /**
   * 更新 MCP 服务器配置
   */
  async updateServer(id, updates) {
    const config = await this.database.getMCPServer(id);
    if (!config) {
      throw new Error(`MCP 服务器不存在: ${id}`);
    }
    const updatedConfig = {
      ...config,
      ...updates,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await this.database.saveMCPServer(updatedConfig);
    const proc = this.processes.get(id);
    if (proc && proc.runtime.status === "running") {
      if (updates.command || updates.args || updates.environment || updates.assignedPort) {
        console.log(`[MCPManager] ${config.name} 配置已更改，重启服务器...`);
        await this.stopServer(id);
        await this.startServer(id);
      }
    }
  }
  /**
   * 删除 MCP 服务器
   */
  async removeServer(id) {
    if (this.processes.has(id)) {
      await this.stopServer(id);
    }
    const config = await this.database.getMCPServer(id);
    if (config && this.openCodePort) {
      await this.unregisterFromOpenCode(config.name);
    }
    await this.database.deleteMCPServer(id);
    console.log(`[MCPManager] 删除 MCP 服务器: ${id}`);
  }
  /**
   * 启动单个 MCP 服务器
   */
  async startServer(id) {
    const config = await this.database.getMCPServer(id);
    if (!config) {
      throw new Error(`MCP 服务器不存在: ${id}`);
    }
    if (this.startingServers.has(id)) {
      console.log(`[MCPManager] ${config.name} 正在启动中，跳过重复启动`);
      return;
    }
    const existingProc = this.processes.get(id);
    if (existingProc) {
      const status = existingProc.runtime.status;
      if (status === "starting" || status === "running" || status === "connected") {
        console.log(`[MCPManager] ${config.name} 已在运行中 (状态: ${status})`);
        return;
      }
      if (status === "error" && existingProc.process?.pid) {
        console.log(`[MCPManager] ${config.name} 处于错误状态，先清理旧进程...`);
        existingProc.intentionallyStopped = true;
        try {
          process.kill(existingProc.process.pid, "SIGKILL");
        } catch {
        }
        await this.sleep(1e3);
      }
      this.processes.delete(id);
    }
    this.startingServers.add(id);
    console.log(`[MCPManager] 开始启动 ${config.name}...`);
    const runtime = {
      id,
      status: "starting",
      port: config.assignedPort,
      connectedToOpenCode: false
    };
    this.emit("status-changed", id, runtime);
    try {
      if (config.runMode === "remote") {
        runtime.status = "running";
        runtime.startedAt = (/* @__PURE__ */ new Date()).toISOString();
        this.processes.set(id, {
          process: null,
          config,
          runtime,
          intentionallyStopped: false,
          restartAttempts: 0,
          lastRestartTime: 0
        });
        this.emit("status-changed", id, runtime);
        if (this.openCodePort) {
          await this.registerToOpenCode(config);
        }
        this.startingServers.delete(id);
        return;
      }
      if (config.assignedPort && await this.isPortInUse(config.assignedPort)) {
        console.log(`[MCPManager] 端口 ${config.assignedPort} 被占用，尝试释放...`);
        await this.killProcessOnPort(config.assignedPort);
        await this.sleep(1e3);
        if (await this.isPortInUse(config.assignedPort)) {
          throw new Error(`端口 ${config.assignedPort} 被占用且无法释放`);
        }
      }
      const args = [
        ...config.command?.slice(1) || [],
        ...config.args || [],
        "--port",
        String(config.assignedPort)
      ];
      const command = config.command?.[0] || "npx";
      console.log(`[MCPManager] 启动命令: ${command} ${args.join(" ")}`);
      const proc = spawn(command, args, {
        env: {
          ...process.env,
          ...config.environment,
          // 确保 PATH 包含常用的 node 安装位置
          PATH: `${process.env.PATH}:/usr/local/bin:/opt/homebrew/bin`
        },
        stdio: ["ignore", "pipe", "pipe"],
        detached: false
      });
      proc.stdout?.on("data", (data) => {
        console.log(`[MCP:${config.name}] ${data.toString().trim()}`);
      });
      proc.stderr?.on("data", (data) => {
        console.error(`[MCP:${config.name}] ${data.toString().trim()}`);
      });
      this.monitorProcess(id, proc, config);
      runtime.pid = proc.pid;
      runtime.startedAt = (/* @__PURE__ */ new Date()).toISOString();
      this.processes.set(id, {
        process: proc,
        config,
        runtime,
        intentionallyStopped: false,
        restartAttempts: 0,
        lastRestartTime: Date.now()
      });
      const started = await this.waitForHealthy(id, config.assignedPort, {
        timeout: 3e4,
        interval: 1e3,
        retries: 3
      });
      if (!started) {
        throw new Error("MCP 服务器启动超时");
      }
      runtime.status = "running";
      this.emit("status-changed", id, runtime);
      console.log(`[MCPManager] ${config.name} 启动成功 (PID: ${proc.pid}, 端口: ${config.assignedPort})`);
      await this.sleep(2e3);
      const currentProc = this.processes.get(id);
      if (!currentProc || currentProc.intentionallyStopped) {
        console.log(`[MCPManager] ${config.name} 已停止，跳过注册`);
        this.startingServers.delete(id);
        return;
      }
      if (this.openCodePort) {
        if (proc.pid && this.isProcessRunning(proc.pid)) {
          await this.registerToOpenCode(config);
        } else {
          console.log(`[MCPManager] ${config.name} 进程已退出，跳过注册`);
        }
      }
      this.startingServers.delete(id);
    } catch (error) {
      this.startingServers.delete(id);
      runtime.status = "error";
      runtime.lastError = error.message;
      this.emit("status-changed", id, runtime);
      await this.cleanupServer(id);
      throw error;
    }
  }
  /**
   * 停止单个 MCP 服务器
   */
  async stopServer(id) {
    const proc = this.processes.get(id);
    if (!proc) {
      console.log(`[MCPManager] ${id} 未在运行`);
      return;
    }
    console.log(`[MCPManager] 停止 ${proc.config.name}...`);
    proc.intentionallyStopped = true;
    if (this.openCodePort) {
      await this.unregisterFromOpenCode(proc.config.name);
    }
    if (proc.process && proc.process.pid) {
      try {
        process.kill(proc.process.pid, "SIGTERM");
        await new Promise((resolve) => {
          const timeout = setTimeout(() => {
            try {
              process.kill(proc.process.pid, "SIGKILL");
            } catch {
            }
            resolve();
          }, 5e3);
          proc.process.once("exit", () => {
            clearTimeout(timeout);
            resolve();
          });
        });
      } catch (error) {
        console.error(`[MCPManager] 终止进程失败:`, error);
      }
    }
    proc.runtime.status = "stopped";
    proc.runtime.pid = void 0;
    proc.runtime.connectedToOpenCode = false;
    this.emit("status-changed", id, proc.runtime);
    this.processes.delete(id);
    console.log(`[MCPManager] ${proc.config.name} 已停止`);
  }
  /**
   * 获取所有服务器状态
   */
  async getServersStatus() {
    const configs = await this.database.getMCPServers();
    return configs.map((config) => {
      const proc = this.processes.get(config.id);
      const runtime = proc?.runtime || {
        id: config.id,
        status: "stopped",
        port: config.assignedPort,
        connectedToOpenCode: false
      };
      return { ...config, runtime };
    });
  }
  /**
   * 获取单个服务器状态
   */
  async getServerStatus(id) {
    const config = await this.database.getMCPServer(id);
    if (!config) return null;
    const proc = this.processes.get(id);
    const runtime = proc?.runtime || {
      id,
      status: "stopped",
      port: config.assignedPort,
      connectedToOpenCode: false
    };
    return { ...config, runtime };
  }
  /**
   * 获取所有服务器配置（带运行时状态）
   */
  async getServers() {
    return this.getServersStatus();
  }
  /**
   * 获取单个服务器的运行时状态
   */
  getRuntimeStatus(id) {
    const proc = this.processes.get(id);
    return proc?.runtime || null;
  }
  /**
   * 获取所有服务器的运行时状态
   */
  getAllRuntimeStatus() {
    const result = {};
    for (const [id, proc] of this.processes) {
      result[id] = proc.runtime;
    }
    return result;
  }
  // ========== 内部方法 ==========
  /**
   * 分配端口
   */
  async allocatePort(type) {
    const preset = PRESETS[type];
    const preferredPort = BASE_PORT + (preset?.portOffset || 0);
    if (!await this.isPortInUse(preferredPort)) {
      const existing = await this.database.getMCPServerByPort(preferredPort);
      if (!existing) {
        return preferredPort;
      }
    }
    for (let port = BASE_PORT; port < BASE_PORT + 100; port++) {
      if (await this.isPortInUse(port)) continue;
      const existing = await this.database.getMCPServerByPort(port);
      if (!existing) {
        return port;
      }
    }
    throw new Error("无法分配 MCP 端口：所有端口都被占用");
  }
  /**
   * 检查端口是否被占用
   */
  isPortInUse(port) {
    return new Promise((resolve) => {
      const server = net.createServer();
      server.once("error", () => resolve(true));
      server.once("listening", () => {
        server.close();
        resolve(false);
      });
      server.listen(port, "127.0.0.1");
    });
  }
  /**
   * 终止占用端口的进程
   */
  async killProcessOnPort(port) {
    return new Promise((resolve) => {
      const { exec } = require2("child_process");
      exec(`lsof -ti:${port} | xargs kill -9 2>/dev/null`, () => {
        resolve();
      });
    });
  }
  /**
   * 等待服务器健康
   */
  async waitForHealthy(id, port, options) {
    const startTime = Date.now();
    while (Date.now() - startTime < options.timeout) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/`, {
          method: "GET",
          signal: AbortSignal.timeout(2e3)
        });
        return true;
      } catch {
      }
      await this.sleep(options.interval);
    }
    return false;
  }
  /**
   * 向 OpenCode 注册 MCP (通过配置文件)
   */
  async registerToOpenCode(config) {
    if (!this.openCodePort) {
      console.warn(`[MCPManager] OpenCode 未连接，无法注册 ${config.name}`);
      return false;
    }
    try {
      const configContent = await this.readOpencodeConfig();
      const mcpName = config.name.toLowerCase().replace(/\s+/g, "-");
      const preset = PRESETS[config.type];
      let mcpConfig;
      if (config.runMode === "remote") {
        console.log(`[MCPManager] 配置远程MCP: ${config.name}`);
        console.log(`[MCPManager] Remote URL: ${config.remoteUrl}`);
        console.log(`[MCPManager] Remote Headers:`, config.remoteHeaders);
        mcpConfig = {
          type: "remote",
          url: config.remoteUrl,
          enabled: config.enabled
        };
        if (config.remoteHeaders && Object.keys(config.remoteHeaders).length > 0) {
          mcpConfig.headers = config.remoteHeaders;
        }
      } else {
        const sseEndpoint = preset?.sseEndpoint || "/sse";
        const url = `http://${this.hostIP}:${config.assignedPort}${sseEndpoint}`;
        mcpConfig = {
          type: "remote",
          // 使用 remote 类型连接到本地MCP服务器
          url,
          enabled: config.enabled
        };
      }
      if (!configContent.mcp) {
        configContent.mcp = {};
      }
      configContent.mcp[mcpName] = mcpConfig;
      await this.writeOpencodeConfig(configContent);
      console.log(`[MCPManager] ${config.name} 配置已写入 opencode.json`);
      console.log(`[MCPManager] MCP配置内容:`, JSON.stringify(mcpConfig, null, 2));
      await this.reloadOpencodeConfig();
      await this.sleep(3e3);
      const connected = await this.checkMCPConnection(mcpName);
      const proc = this.processes.get(config.id);
      if (proc) {
        proc.runtime.connectedToOpenCode = connected;
        proc.runtime.status = connected ? "connected" : "running";
        this.emit("status-changed", config.id, proc.runtime);
      }
      return connected;
    } catch (error) {
      console.error(`[MCPManager] 注册 ${config.name} 失败:`, error.message);
      const proc = this.processes.get(config.id);
      if (proc) {
        proc.runtime.connectedToOpenCode = false;
        proc.runtime.lastError = error.message;
        this.emit("status-changed", config.id, proc.runtime);
      }
      return false;
    }
  }
  /**
   * 读取 opencode.json 配置（直接从项目目录读取）
   */
  async readOpencodeConfig() {
    try {
      const configPath = path.join(this.projectPath, ".opencode", "opencode.json");
      const content = await fs.readFile(configPath, "utf-8");
      return JSON.parse(content);
    } catch (error) {
      console.warn(`[MCPManager] 读取配置失败，使用默认配置:`, error);
      return {
        "$schema": "https://opencode.ai/config.json",
        "default_agent": "build",
        "permission": {
          "write": "allow",
          "edit": "allow",
          "bash": "allow"
        },
        "tools": {
          "todowrite": true,
          "todoread": true,
          "question": true
        }
      };
    }
  }
  /**
   * 写入 opencode.json 配置（直接写入项目目录）
   */
  async writeOpencodeConfig(config) {
    try {
      const configDir = path.join(this.projectPath, ".opencode");
      const configPath = path.join(configDir, "opencode.json");
      await fs.mkdir(configDir, { recursive: true });
      const content = JSON.stringify(config, null, 2);
      await fs.writeFile(configPath, content, "utf-8");
      console.log(`[MCPManager] 配置已写入: ${configPath}`);
    } catch (error) {
      console.error(`[MCPManager] 写入配置失败:`, error);
      throw error;
    }
  }
  /**
   * 重新加载 OpenCode 配置
   * 通过重启 OpenCode 进程来实现
   */
  async reloadOpencodeConfig() {
    if (!this.docker) {
      console.warn(`[MCPManager] Docker服务未配置，无法重载OpenCode配置`);
      return;
    }
    try {
      console.log(`[MCPManager] 尝试重新加载OpenCode配置...`);
      const findPidOutput = await this.docker.exec([
        "sh",
        "-c",
        'pgrep -f "opencode serve"'
      ]);
      const pid = findPidOutput.trim();
      if (pid) {
        console.log(`[MCPManager] 找到OpenCode进程 PID: ${pid}`);
        try {
          await this.docker.exec(["kill", "-HUP", pid]);
          console.log(`[MCPManager] 已发送SIGHUP信号到OpenCode进程`);
        } catch (error) {
          console.log(`[MCPManager] SIGHUP失败，尝试重启OpenCode进程...`);
          await this.docker.exec(["kill", pid]);
          await this.sleep(1e3);
          await this.docker.exec([
            "sh",
            "-c",
            "cd /workspace && nohup opencode serve --port 4096 --hostname 0.0.0.0 > /tmp/opencode.log 2>&1 &"
          ]);
          console.log(`[MCPManager] OpenCode进程已重启`);
          await this.sleep(5e3);
        }
      } else {
        console.warn(`[MCPManager] 未找到OpenCode进程，可能已停止`);
      }
    } catch (error) {
      console.error(`[MCPManager] 重载OpenCode配置失败:`, error);
    }
  }
  /**
   * 检查 MCP 连接状态
   */
  async checkMCPConnection(mcpName) {
    try {
      const response = await fetch(`http://localhost:${this.openCodePort}/mcp/status`, {
        signal: AbortSignal.timeout(5e3)
      });
      if (!response.ok) {
        return false;
      }
      const status = await response.json();
      return status[mcpName]?.status === "connected";
    } catch {
      return false;
    }
  }
  /**
   * 从 OpenCode 注销 MCP (从配置文件删除)
   */
  async unregisterFromOpenCode(name) {
    if (!this.openCodePort) return;
    try {
      const mcpName = name.toLowerCase().replace(/\s+/g, "-");
      const configContent = await this.readOpencodeConfig();
      if (configContent.mcp && configContent.mcp[mcpName]) {
        delete configContent.mcp[mcpName];
        await this.writeOpencodeConfig(configContent);
        console.log(`[MCPManager] ${name} 已从 opencode.json 移除`);
      }
    } catch (error) {
      console.warn(`[MCPManager] 注销 ${name} 失败:`, error);
    }
  }
  /**
   * 监控进程
   */
  monitorProcess(id, proc, config) {
    const MAX_RESTART_ATTEMPTS = 3;
    const RESTART_COOLDOWN_MS = 1e4;
    proc.on("exit", async (code, signal) => {
      console.log(`[MCPManager] ${config.name} 退出: code=${code}, signal=${signal}`);
      const mcpProc = this.processes.get(id);
      if (!mcpProc) return;
      if (mcpProc.intentionallyStopped) {
        console.log(`[MCPManager] ${config.name} 是用户主动停止的，不重启`);
        mcpProc.runtime.status = "stopped";
        mcpProc.runtime.connectedToOpenCode = false;
        this.emit("status-changed", id, mcpProc.runtime);
        return;
      }
      if (code === 0) {
        console.log(`[MCPManager] ${config.name} 正常退出 (code=0)`);
        mcpProc.runtime.status = "stopped";
        mcpProc.runtime.connectedToOpenCode = false;
        this.emit("status-changed", id, mcpProc.runtime);
        return;
      }
      if (mcpProc.restartAttempts >= MAX_RESTART_ATTEMPTS) {
        console.error(`[MCPManager] ${config.name} 重启次数已达上限 (${MAX_RESTART_ATTEMPTS})，停止重启`);
        mcpProc.runtime.status = "error";
        mcpProc.runtime.lastError = `重启失败次数过多 (${MAX_RESTART_ATTEMPTS} 次)`;
        this.emit("status-changed", id, mcpProc.runtime);
        return;
      }
      const now = Date.now();
      const timeSinceLastRestart = now - mcpProc.lastRestartTime;
      if (timeSinceLastRestart < RESTART_COOLDOWN_MS) {
        console.log(`[MCPManager] ${config.name} 重启冷却中，等待 ${RESTART_COOLDOWN_MS - timeSinceLastRestart}ms`);
      }
      const latestConfig = await this.database.getMCPServer(id);
      if (!latestConfig?.enabled || !latestConfig?.autoStart) {
        console.log(`[MCPManager] ${config.name} 未启用自动重启`);
        mcpProc.runtime.status = "stopped";
        mcpProc.runtime.connectedToOpenCode = false;
        this.emit("status-changed", id, mcpProc.runtime);
        return;
      }
      mcpProc.runtime.status = "error";
      mcpProc.runtime.lastError = `进程退出 (code: ${code})`;
      this.emit("status-changed", id, mcpProc.runtime);
      const delay = Math.max(RESTART_COOLDOWN_MS - timeSinceLastRestart, 0) + mcpProc.restartAttempts * 2e3;
      console.log(`[MCPManager] ${config.name} 将在 ${delay}ms 后重启 (第 ${mcpProc.restartAttempts + 1} 次尝试)`);
      setTimeout(async () => {
        try {
          const currentProc = this.processes.get(id);
          if (!currentProc || currentProc.intentionallyStopped) {
            console.log(`[MCPManager] ${config.name} 已被停止，取消重启`);
            return;
          }
          currentProc.restartAttempts++;
          currentProc.lastRestartTime = Date.now();
          this.processes.delete(id);
          console.log(`[MCPManager] 尝试重启 ${config.name}...`);
          await this.startServer(id);
          const newProc = this.processes.get(id);
          if (newProc) {
            newProc.restartAttempts = 0;
          }
        } catch (error) {
          console.error(`[MCPManager] 重启 ${config.name} 失败:`, error);
        }
      }, delay);
    });
    proc.on("error", (error) => {
      console.error(`[MCPManager] ${config.name} 进程错误:`, error);
      const mcpProc = this.processes.get(id);
      if (mcpProc) {
        mcpProc.runtime.status = "error";
        mcpProc.runtime.lastError = error.message;
        this.emit("status-changed", id, mcpProc.runtime);
      }
    });
  }
  /**
   * 清理服务器
   */
  async cleanupServer(id) {
    const proc = this.processes.get(id);
    if (proc?.process?.pid) {
      try {
        process.kill(proc.process.pid, "SIGKILL");
      } catch {
      }
    }
    this.processes.delete(id);
  }
  /**
   * 自动重连检查
   */
  startAutoReconnect() {
    if (this.reconnectInterval) {
      clearInterval(this.reconnectInterval);
    }
    this.reconnectInterval = setInterval(async () => {
      if (!this.openCodePort) return;
      for (const [id, proc] of this.processes) {
        if (proc.runtime.status !== "running" || proc.runtime.connectedToOpenCode) {
          continue;
        }
        const config = await this.database.getMCPServer(id);
        if (!config?.enabled) continue;
        console.log(`[MCPManager] 尝试重新连接 ${config.name} 到 OpenCode...`);
        await this.registerToOpenCode(config);
      }
    }, 3e4);
  }
  /**
   * 获取宿主机 IP
   */
  async getHostIP() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
      for (const iface of interfaces[name] || []) {
        if (iface.internal || iface.family !== "IPv4") continue;
        if (name === "en0" || name === "eth0") {
          return iface.address;
        }
      }
    }
    for (const name of Object.keys(interfaces)) {
      for (const iface of interfaces[name] || []) {
        if (!iface.internal && iface.family === "IPv4") {
          return iface.address;
        }
      }
    }
    return "127.0.0.1";
  }
  /**
   * 辅助函数：睡眠
   */
  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  /**
   * 检查进程是否还在运行
   */
  isProcessRunning(pid) {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  }
}
const ACCESS_LEVEL_CAPABILITIES = {
  "read": ["read", "list"],
  "read-write": ["read", "list", "write"],
  "full": ["read", "list", "write", "delete"]
};
class FolderPermissionManager {
  permissions = /* @__PURE__ */ new Map();
  pendingRequests = /* @__PURE__ */ new Map();
  listeners = /* @__PURE__ */ new Set();
  constructor() {
  }
  /**
   * Grant access to a folder
   */
  grantAccess(path2, level, sessionId, expiresAt) {
    const id = randomUUID();
    const permission = {
      id,
      path: this.normalizePath(path2),
      displayName: basename(path2),
      accessLevel: level,
      grantedAt: Date.now(),
      expiresAt,
      sessionId
    };
    this.permissions.set(permission.path, permission);
    this.emit({ type: "permission_granted", permission });
    console.log(`[Permission] Granted ${level} access to: ${path2}`);
    return permission;
  }
  /**
   * Revoke access to a folder
   */
  revokeAccess(path2) {
    const normalizedPath = this.normalizePath(path2);
    const permission = this.permissions.get(normalizedPath);
    if (permission) {
      this.permissions.delete(normalizedPath);
      this.emit({ type: "permission_revoked", permission });
      console.log(`[Permission] Revoked access to: ${path2}`);
    }
  }
  /**
   * Update access level for a folder
   */
  updateAccessLevel(path2, newLevel) {
    const normalizedPath = this.normalizePath(path2);
    const existing = this.permissions.get(normalizedPath);
    if (existing) {
      const updated = {
        ...existing,
        accessLevel: newLevel
      };
      this.permissions.set(normalizedPath, updated);
      this.emit({ type: "permission_updated", permission: updated });
      console.log(`[Permission] Updated ${path2} to ${newLevel}`);
      return updated;
    }
    return null;
  }
  /**
   * Check if an operation is allowed on a path
   */
  checkAccess(targetPath, operation) {
    const normalizedTarget = this.normalizePath(targetPath);
    this.cleanupExpiredPermissions();
    for (const permission of this.permissions.values()) {
      if (this.isPathCovered(normalizedTarget, permission.path)) {
        const allowedOperations = ACCESS_LEVEL_CAPABILITIES[permission.accessLevel];
        if (allowedOperations.includes(operation)) {
          return {
            allowed: true,
            permission,
            reason: `Allowed by permission for ${permission.displayName}`
          };
        } else {
          return {
            allowed: false,
            permission,
            reason: `Access level '${permission.accessLevel}' does not allow '${operation}' operation`
          };
        }
      }
    }
    return {
      allowed: false,
      reason: "No permission granted for this path"
    };
  }
  /**
   * Validate if a path is within any authorized folder
   */
  validatePath(targetPath) {
    const normalizedTarget = this.normalizePath(targetPath);
    for (const permission of this.permissions.values()) {
      if (this.isPathCovered(normalizedTarget, permission.path)) {
        if (permission.expiresAt && Date.now() > permission.expiresAt) {
          continue;
        }
        return true;
      }
    }
    return false;
  }
  /**
   * Get all current permissions
   */
  getPermissions() {
    this.cleanupExpiredPermissions();
    return Array.from(this.permissions.values());
  }
  /**
   * Get permission for a specific path
   */
  getPermission(path2) {
    const normalizedPath = this.normalizePath(path2);
    return this.permissions.get(normalizedPath) || null;
  }
  /**
   * Create a permission request (triggered by AI needing access)
   */
  createRequest(path2, requestedLevel, reason) {
    const request = {
      id: randomUUID(),
      path: this.normalizePath(path2),
      requestedLevel,
      reason,
      timestamp: Date.now(),
      status: "pending"
    };
    this.pendingRequests.set(request.id, request);
    this.emit({ type: "permission_requested", request });
    return request;
  }
  /**
   * Resolve a pending request
   */
  resolveRequest(requestId, granted, grantedLevel) {
    const request = this.pendingRequests.get(requestId);
    if (!request) {
      return null;
    }
    request.status = granted ? "granted" : "denied";
    this.pendingRequests.delete(requestId);
    if (granted) {
      this.grantAccess(request.path, grantedLevel || request.requestedLevel);
    }
    this.emit({
      type: granted ? "request_approved" : "request_denied",
      request
    });
    return request;
  }
  /**
   * Get all pending requests
   */
  getPendingRequests() {
    return Array.from(this.pendingRequests.values());
  }
  /**
   * Clear all permissions (e.g., when session ends)
   */
  clearAll() {
    this.permissions.clear();
    this.pendingRequests.clear();
    this.emit({ type: "permissions_cleared" });
    console.log("[Permission] All permissions cleared");
  }
  /**
   * Clear permissions for a specific session
   */
  clearSession(sessionId) {
    for (const [path2, permission] of this.permissions.entries()) {
      if (permission.sessionId === sessionId) {
        this.permissions.delete(path2);
      }
    }
    this.emit({ type: "session_cleared", sessionId });
  }
  /**
   * Get folders that can be mounted to Docker
   */
  getMountableFolders() {
    return this.getPermissions().map((p) => ({
      path: p.path,
      accessLevel: p.accessLevel
    }));
  }
  /**
   * Subscribe to permission events
   */
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  // ============ Private Methods ============
  normalizePath(path2) {
    return path2.replace(/\/+$/, "");
  }
  isPathCovered(targetPath, permissionPath) {
    const normalizedTarget = this.normalizePath(targetPath);
    const normalizedPermission = this.normalizePath(permissionPath);
    return normalizedTarget === normalizedPermission || normalizedTarget.startsWith(normalizedPermission + "/");
  }
  cleanupExpiredPermissions() {
    const now = Date.now();
    for (const [path2, permission] of this.permissions.entries()) {
      if (permission.expiresAt && now > permission.expiresAt) {
        this.permissions.delete(path2);
        this.emit({ type: "permission_expired", permission });
        console.log(`[Permission] Expired: ${path2}`);
      }
    }
  }
  emit(event) {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error("[Permission] Event listener error:", error);
      }
    }
  }
}
let permissionManager = null;
function getPermissionManager() {
  if (!permissionManager) {
    permissionManager = new FolderPermissionManager();
  }
  return permissionManager;
}
const GLOBAL_SKILL_DIR = path.join(app.getPath("home"), ".config", "opencode", "skill");
let PROJECT_SKILL_DIR = null;
function setProjectSkillDir(projectPath) {
  PROJECT_SKILL_DIR = path.join(projectPath, ".opencode", "skill");
  console.log("[SkillFileManager] Project skill directory set to:", PROJECT_SKILL_DIR);
}
function getActiveSkillDir() {
  return PROJECT_SKILL_DIR || GLOBAL_SKILL_DIR;
}
function toValidSkillName(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-").slice(0, 64);
}
function generateSkillContent(skill) {
  const validName = toValidSkillName(skill.name);
  const description = (skill.description || skill.name).slice(0, 1024);
  const frontmatter = [
    "---",
    `name: ${validName}`,
    `description: ${description}`,
    "compatibility: opencode",
    "---",
    ""
  ].join("\n");
  let content = skill.content || `# ${skill.name}

${skill.description || ""}`;
  const frontmatterRegex = /^---\n[\s\S]*?\n---\n*/;
  content = content.replace(frontmatterRegex, "");
  return frontmatter + content;
}
function getSkillDir(skillName) {
  const validName = toValidSkillName(skillName);
  return path.join(getActiveSkillDir(), validName);
}
function getSkillFilePath(skillName) {
  return path.join(getSkillDir(skillName), "SKILL.md");
}
async function createSkillFile(skill) {
  const skillDir = getSkillDir(skill.name);
  const skillFile = getSkillFilePath(skill.name);
  console.log("[SkillFileManager] Creating skill file:", skillFile);
  if (!fs$1.existsSync(skillDir)) {
    fs$1.mkdirSync(skillDir, { recursive: true });
  }
  const content = generateSkillContent(skill);
  fs$1.writeFileSync(skillFile, content, "utf-8");
  console.log("[SkillFileManager] Skill file created successfully");
}
async function removeSkillFile(skillName) {
  const skillDir = getSkillDir(skillName);
  const skillFile = getSkillFilePath(skillName);
  console.log("[SkillFileManager] Removing skill file:", skillFile);
  if (fs$1.existsSync(skillFile)) {
    fs$1.unlinkSync(skillFile);
  }
  if (fs$1.existsSync(skillDir)) {
    try {
      const files = fs$1.readdirSync(skillDir);
      if (files.length === 0) {
        fs$1.rmdirSync(skillDir);
      }
    } catch (e) {
    }
  }
  console.log("[SkillFileManager] Skill file removed successfully");
}
async function syncSkillFile(skill) {
  if (skill.status === "active") {
    await createSkillFile(skill);
  } else {
    await removeSkillFile(skill.name);
  }
}
function getActiveSkillDirPath() {
  return getActiveSkillDir();
}
const TODO_WRITE_GUIDANCE = `# Task Management Instructions

IMPORTANT: When the user asks you to perform multi-step tasks, you MUST proactively use the TodoWrite tool to track progress.

## When to Use TodoWrite

Use the TodoWrite tool at the START of tasks that involve:
- Multiple steps or subtasks
- Code modifications across multiple files
- Bug investigation and fixes
- Feature implementation
- Refactoring work
- Any task that will take more than one action to complete

## How to Use TodoWrite

Break down the task into clear, actionable steps with:
- **content**: What needs to be done (imperative form, e.g., "Fix the bug")
- **activeForm**: Present continuous description (e.g., "Fixing the bug")
- **status**: "in_progress" for current task, "pending" for upcoming, "completed" for finished

Example:
\`\`\`
Use TodoWrite tool with:
{
  "todos": [
    { "content": "Analyze the codebase", "activeForm": "Analyzing the codebase", "status": "in_progress" },
    { "content": "Identify the root cause", "activeForm": "Identifying the root cause", "status": "pending" },
    { "content": "Implement the fix", "activeForm": "Implementing the fix", "status": "pending" },
    { "content": "Test the changes", "activeForm": "Testing the changes", "status": "pending" }
  ]
}
\`\`\`

## Update Progress

As you complete each step:
1. Mark the current todo as "completed"
2. Mark the next todo as "in_progress"
3. Use TodoWrite again to update the list

## When NOT to Use TodoWrite

Skip TodoWrite for:
- Simple one-step tasks (e.g., "What is X?")
- Purely informational questions
- Quick lookups or explanations

Remember: The TodoWrite tool provides users with real-time visibility into your progress through the Progress panel in the UI.`;
const OUTPUT_FILE_GUIDANCE = `# File Output Instructions

IMPORTANT: You are running inside a Docker container. The /workspace directory is directly mounted to the user's selected project folder on their host machine.

## Directory Structure

1. **/workspace** - Main working directory (SHARED with host)
   - This is mounted to the user's project folder on their host machine
   - Files you create/modify here are immediately visible to the user
   - Save all work files, documents, and deliverables here

2. **/output** - Additional output directory (also mounted to host)
   - Alternative location for deliverables
   - Maps to the application's data folder

## Important

- Files saved to /workspace are directly accessible on the user's machine
- You do NOT need to tell users to copy files - they can access them directly
- When you save a file to /workspace/example.md, the user can find it in their project folder as example.md`;
const DEFAULT_SYSTEM_PROMPT = `${TODO_WRITE_GUIDANCE}

${OUTPUT_FILE_GUIDANCE}`;
let mainWindow = null;
const dockerController = new DockerController();
const database = new DatabaseService();
let opencodeService = null;
let eventStreamService = null;
let mcpManager = null;
const PROVIDER_ID_MAP = {
  google: "google",
  openai: "openai",
  anthropic: "anthropic",
  "openai-compatible": "openai-compatible"
};
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1e3,
    minHeight: 700,
    center: true,
    show: false,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 18 },
    autoHideMenuBar: true,
    backgroundColor: "#fafafa",
    webPreferences: {
      preload: join(__dirname, "../preload/index.mjs"),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  mainWindow.on("ready-to-show", () => {
    mainWindow?.show();
  });
  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: "deny" };
  });
  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    mainWindow.loadURL(process.env["ELECTRON_RENDERER_URL"]);
  } else {
    mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
  }
}
async function initializeServices() {
  await database.initialize();
  console.log("Database initialized");
  const skills = await database.getSkills();
  const activeSkills = skills.filter((s) => s.status === "active");
  console.log(`[Startup] Syncing ${activeSkills.length} active skills to file system`);
  for (const skill of activeSkills) {
    try {
      await syncSkillFile(skill);
      console.log(`[Startup] Synced skill: ${skill.name}`);
    } catch (error) {
      console.error(`[Startup] Failed to sync skill ${skill.name}:`, error);
    }
  }
  const dockerAvailable = await dockerController.checkDocker();
  if (!dockerAvailable) {
    dialog.showErrorBox(
      "Docker Not Found",
      "Legal Cowork requires Docker to run. Please install Docker Desktop and try again."
    );
  }
}
async function syncAuthToServer() {
  if (!opencodeService) {
    console.log("Cannot sync auth: OpenCode service not initialized");
    return;
  }
  try {
    const { apiKeys, baseUrls } = await database.getApiKeys();
    console.log("Syncing API keys to OpenCode server...");
    for (const [providerId, apiKey] of Object.entries(apiKeys)) {
      if (apiKey && apiKey.length > 0) {
        const opencodeProviderId = PROVIDER_ID_MAP[providerId] || providerId;
        const baseUrl = baseUrls?.[providerId];
        try {
          await opencodeService.setAuth(opencodeProviderId, apiKey, baseUrl);
          console.log(`  - ${opencodeProviderId}: configured`);
        } catch (error) {
          console.error(`  - ${opencodeProviderId}: failed - ${error}`);
        }
      }
    }
    console.log("Auth sync completed");
  } catch (error) {
    console.error("Failed to sync auth to server:", error);
  }
}
function setupIpcHandlers() {
  ipcMain.handle("docker:check", async () => {
    return dockerController.checkDocker();
  });
  ipcMain.handle("docker:start", async (_, projectPath) => {
    try {
      setProjectSkillDir(projectPath);
      const skills = await database.getSkills();
      const activeSkills = skills.filter((s) => s.status === "active");
      console.log(`[Workspace Start] Syncing ${activeSkills.length} active skills to project: ${projectPath}`);
      for (const skill of activeSkills) {
        try {
          await syncSkillFile(skill);
        } catch (error) {
          console.error(`[Workspace Start] Failed to sync skill ${skill.name}:`, error);
        }
      }
      console.log(`[Workspace Start] Skills synced to: ${getActiveSkillDirPath()}`);
      const envVars = await database.getDockerEnvVars();
      const hasApiKey = Object.values(envVars).some((v) => v && v.length > 0);
      if (!hasApiKey) {
        return {
          success: false,
          error: "请先在设置中配置至少一个 API Key"
        };
      }
      const mcpConfigs = await database.getMCPServers();
      const mcpConfigJson = JSON.stringify(mcpConfigs);
      envVars["MCP_SERVERS_CONFIG"] = mcpConfigJson;
      const port = await dockerController.startContainer(projectPath, envVars);
      const serverUrl = `http://localhost:${port}`;
      opencodeService = new OpenCodeService(serverUrl);
      eventStreamService = new EventStreamService(serverUrl);
      await syncAuthToServer();
      mcpManager = new MCPManager(database, dockerController);
      await mcpManager.initialize();
      await mcpManager.onDockerStarted(parseInt(port), projectPath);
      console.log("MCP Manager initialized and started");
      if (mainWindow) {
        console.log("Starting event stream subscription...");
        eventStreamService.subscribe((event) => {
          if (event.type.startsWith("message.")) {
            console.log("Forwarding event to renderer:", event.type, JSON.stringify(event.properties || {}).slice(0, 300));
          } else {
            console.log("Forwarding event to renderer:", event.type);
          }
          mainWindow?.webContents.send("session:event", event);
        }).catch((err) => {
          console.error("Event stream subscription failed:", err);
        });
      } else {
        console.warn("mainWindow is null, cannot start event stream");
      }
      return { success: true, serverUrl };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  });
  ipcMain.handle("docker:stop", async () => {
    if (mcpManager) {
      await mcpManager.shutdown();
      mcpManager = null;
    }
    await dockerController.stopContainer();
    opencodeService = null;
    eventStreamService?.unsubscribe();
    eventStreamService = null;
  });
  ipcMain.handle("docker:status", async () => {
    return dockerController.getStatus();
  });
  ipcMain.handle("session:create", async (_, title, projectPath) => {
    if (!opencodeService) throw new Error("OpenCode service not initialized");
    const session = await opencodeService.createSession(title);
    await database.saveSession({
      ...session,
      project_path: projectPath || null
    });
    return { ...session, project_path: projectPath || null };
  });
  ipcMain.handle("session:list", async () => {
    return database.getSessions();
  });
  ipcMain.handle("session:chat", async (_, { sessionId, message, modelId, providerId }) => {
    console.log("session:chat called", { sessionId, message: message.slice(0, 50), modelId, providerId });
    if (!opencodeService) throw new Error("OpenCode service not initialized");
    try {
      await opencodeService.sendMessage(sessionId, message, modelId, providerId, DEFAULT_SYSTEM_PROMPT);
      console.log("session:chat completed successfully with system prompt");
    } catch (error) {
      const errorStr = String(error);
      if (errorStr.includes("NotFoundError") || errorStr.includes("Resource not found")) {
        console.log("Session not found on server, creating new session...");
        try {
          const newSession = await opencodeService.createSession();
          console.log("Created new server session:", newSession.id);
          await database.saveSession({
            id: newSession.id,
            title: newSession.title || "New session",
            status: "idle"
          });
          await opencodeService.sendMessage(newSession.id, message, modelId, providerId, DEFAULT_SYSTEM_PROMPT);
          console.log("session:chat completed with new session and system prompt");
          return { newSessionId: newSession.id };
        } catch (retryError) {
          console.error("session:chat retry error:", retryError);
          throw retryError;
        }
      }
      console.error("session:chat error:", error);
      throw error;
    }
  });
  ipcMain.handle("session:abort", async (_, sessionId) => {
    if (!opencodeService) throw new Error("OpenCode service not initialized");
    return opencodeService.abortSession(sessionId);
  });
  ipcMain.handle("question:list", async () => {
    if (!opencodeService) throw new Error("OpenCode service not initialized");
    return opencodeService.listQuestions();
  });
  ipcMain.handle("question:reply", async (_, requestId, answers) => {
    if (!opencodeService) throw new Error("OpenCode service not initialized");
    console.log("[Main] question:reply called:", { requestId, answers });
    return opencodeService.replyQuestion(requestId, answers);
  });
  ipcMain.handle("question:reject", async (_, requestId) => {
    if (!opencodeService) throw new Error("OpenCode service not initialized");
    return opencodeService.rejectQuestion(requestId);
  });
  ipcMain.handle("skill:list", async () => {
    const skills = await database.getSkills();
    console.log("[skill:list] Loaded skills:", skills.length, skills.map((s) => ({ id: s.id, name: s.name, status: s.status })));
    return skills;
  });
  ipcMain.handle("skill:save", async (_, skill) => {
    console.log("[skill:save] Saving skill:", skill.id, skill.name, "status:", skill.status);
    console.log("[skill:save] Triggers:", JSON.stringify(skill.triggers));
    await database.saveSkill(skill);
    console.log("[skill:save] Skill saved to database");
    await syncSkillFile(skill);
    console.log("[skill:save] Skill file synced, dir:", getActiveSkillDirPath());
  });
  ipcMain.handle("skill:delete", async (_, skillId) => {
    const skills = await database.getSkills();
    const skill = skills.find((s) => s.id === skillId);
    if (skill) {
      await removeSkillFile(skill.name);
      console.log("[skill:delete] Removed SKILL.md for:", skill.name);
    }
    await database.deleteSkill(skillId);
    console.log("[skill:delete] Deleted skill from database:", skillId);
  });
  ipcMain.handle("skill:active", async () => {
    return database.getActiveSkills();
  });
  ipcMain.handle("skill:match", async (_, message) => {
    const skills = await database.getActiveSkills();
    console.log("[skill:match] Active skills count:", skills.length);
    console.log("[skill:match] Message to match:", message.slice(0, 100));
    const matched = [];
    for (const skill of skills) {
      const triggers = skill.triggers || {};
      const keywords = triggers.keywords || [];
      const patterns = triggers.patterns || [];
      const messageLower = message.toLowerCase();
      const keywordMatch = keywords.some((kw) => messageLower.includes(kw.toLowerCase()));
      const patternMatch = patterns.some((pattern) => {
        try {
          return new RegExp(pattern, "i").test(message);
        } catch {
          return false;
        }
      });
      if (keywordMatch || patternMatch) {
        console.log("[skill:match] Matched skill:", skill.name, "keywords:", keywords);
        matched.push(skill);
      }
    }
    console.log("[skill:match] Total matched:", matched.length);
    return matched;
  });
  ipcMain.handle("fileChange:save", async (_, change) => {
    return database.saveFileChange(change);
  });
  ipcMain.handle("fileChange:list", async (_, sessionId) => {
    return database.getFileChanges(sessionId);
  });
  ipcMain.handle("toolCall:save", async (_, toolCall) => {
    return database.saveToolCall(toolCall);
  });
  ipcMain.handle("toolCall:list", async (_, sessionId) => {
    return database.getToolCalls(sessionId);
  });
  ipcMain.handle("artifact:save", async (_, artifact) => {
    return database.saveArtifact(artifact);
  });
  ipcMain.handle("artifact:list", async (_, sessionId) => {
    return database.getArtifacts(sessionId);
  });
  ipcMain.handle("message:save", async (_, message) => {
    return database.saveMessage(message);
  });
  ipcMain.handle("message:list", async (_, sessionId) => {
    return database.getMessages(sessionId);
  });
  ipcMain.handle("message:delete", async (_, messageId) => {
    return database.deleteMessage(messageId);
  });
  ipcMain.handle("todo:save", async (_, todo) => {
    return database.saveTodo(todo);
  });
  ipcMain.handle("todo:saveBatch", async (_, sessionId, todos) => {
    return database.saveTodos(sessionId, todos);
  });
  ipcMain.handle("todo:list", async (_, sessionId) => {
    return database.getTodos(sessionId);
  });
  ipcMain.handle("todo:delete", async (_, todoId) => {
    return database.deleteTodo(todoId);
  });
  ipcMain.handle("connector:list", async () => {
    return database.getConnectors();
  });
  ipcMain.handle("connector:save", async (_, connector) => {
    return database.saveConnector(connector);
  });
  ipcMain.handle("connector:delete", async (_, connectorId) => {
    return database.deleteConnector(connectorId);
  });
  ipcMain.handle("opencode:getMCPConfig", async () => {
    if (!opencodeService) {
      return null;
    }
    return opencodeService.getMCPConfig();
  });
  ipcMain.handle("opencode:updateMCPConfig", async (_, config) => {
    if (!opencodeService) {
      throw new Error("OpenCode service not available");
    }
    return opencodeService.updateMCPConfig(config);
  });
  ipcMain.handle("opencode:getMCPStatus", async () => {
    if (!opencodeService) {
      return [];
    }
    return opencodeService.getMCPStatus();
  });
  ipcMain.handle("opencode:addMCPServer", async (_, name, config) => {
    if (!opencodeService) {
      throw new Error("OpenCode service not available");
    }
    return opencodeService.addMCPServer(name, config);
  });
  ipcMain.handle("opencode:connectMCPServer", async (_, name) => {
    if (!opencodeService) {
      throw new Error("OpenCode service not available");
    }
    return opencodeService.connectMCPServer(name);
  });
  ipcMain.handle("opencode:disconnectMCPServer", async (_, name) => {
    if (!opencodeService) {
      throw new Error("OpenCode service not available");
    }
    return opencodeService.disconnectMCPServer(name);
  });
  ipcMain.handle("mcp:list", async () => {
    if (!mcpManager) {
      return database.getMCPServers();
    }
    return mcpManager.getServers();
  });
  ipcMain.handle("mcp:get", async (_, serverId) => {
    return database.getMCPServer(serverId);
  });
  ipcMain.handle("mcp:add", async (_, config) => {
    if (!mcpManager) {
      return database.saveMCPServer(config);
    }
    const savedConfig = await mcpManager.addServer(config);
    if (savedConfig.enabled && savedConfig.autoStart) {
      try {
        console.log(`[MCP] Auto-starting newly added server: ${savedConfig.name}`);
        await mcpManager.startServer(savedConfig.id);
      } catch (error) {
        console.error(`[MCP] Failed to auto-start ${savedConfig.name}:`, error.message);
      }
    }
    return savedConfig;
  });
  ipcMain.handle("mcp:update", async (_, config) => {
    await database.saveMCPServer(config);
    if (mcpManager) {
      const runtime = mcpManager.getRuntimeStatus(config.id);
      if (runtime && runtime.status === "running") {
        await mcpManager.stopServer(config.id);
        await mcpManager.startServer(config.id);
      }
    }
    return { success: true };
  });
  ipcMain.handle("mcp:delete", async (_, serverId) => {
    if (mcpManager) {
      return mcpManager.removeServer(serverId);
    }
    return database.deleteMCPServer(serverId);
  });
  ipcMain.handle("mcp:start", async (_, serverId) => {
    if (!mcpManager) {
      return { success: false, error: "MCP Manager not initialized" };
    }
    try {
      await mcpManager.startServer(serverId);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });
  ipcMain.handle("mcp:stop", async (_, serverId) => {
    if (!mcpManager) {
      return { success: false, error: "MCP Manager not initialized" };
    }
    try {
      await mcpManager.stopServer(serverId);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });
  ipcMain.handle("mcp:restart", async (_, serverId) => {
    if (!mcpManager) {
      return { success: false, error: "MCP Manager not initialized" };
    }
    try {
      await mcpManager.stopServer(serverId);
      await mcpManager.startServer(serverId);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });
  ipcMain.handle("mcp:enable", async (_, serverId, enabled) => {
    await database.updateMCPServerEnabled(serverId, enabled);
    if (mcpManager) {
      if (enabled) {
        await mcpManager.startServer(serverId);
      } else {
        await mcpManager.stopServer(serverId);
      }
    }
    return { success: true };
  });
  ipcMain.handle("mcp:runtime", async (_, serverId) => {
    if (!mcpManager) {
      return null;
    }
    return mcpManager.getRuntimeStatus(serverId);
  });
  ipcMain.handle("mcp:runtimeAll", async () => {
    if (!mcpManager) {
      return {};
    }
    return mcpManager.getAllRuntimeStatus();
  });
  ipcMain.handle("file:selectFolder", async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ["openDirectory"]
    });
    return result.filePaths[0] || null;
  });
  ipcMain.handle("file:selectFile", async () => {
    const { basename: basename2 } = await import("path");
    const { stat, readFile } = await import("fs/promises");
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ["openFile"],
      filters: [
        { name: "Documents", extensions: ["pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx"] },
        { name: "Text Files", extensions: ["txt", "md", "json", "js", "ts", "tsx", "jsx", "py", "java", "go", "rs", "c", "cpp", "h", "hpp", "css", "html", "xml", "yaml", "yml", "toml", "ini", "cfg", "conf", "sh", "bash", "zsh", "sql", "csv"] },
        { name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "svg", "webp", "bmp", "ico"] },
        { name: "Archives", extensions: ["zip", "tar", "gz", "7z", "rar"] },
        { name: "All Files", extensions: ["*"] }
      ]
    });
    if (result.canceled || !result.filePaths[0]) {
      return null;
    }
    const filePath = result.filePaths[0];
    const fileName = basename2(filePath);
    let size = 0;
    try {
      const stats = await stat(filePath);
      size = stats.size;
    } catch (error) {
      console.error("Failed to get file stats:", error);
    }
    const textExtensions = ["txt", "md", "json", "js", "ts", "tsx", "jsx", "py", "java", "go", "rs", "c", "cpp", "h", "hpp", "css", "html", "xml", "yaml", "yml", "toml", "ini", "cfg", "conf", "sh", "bash", "zsh", "sql", "csv", "log"];
    const ext = fileName.split(".").pop()?.toLowerCase() || "";
    let content;
    if (textExtensions.includes(ext)) {
      try {
        const buffer = await readFile(filePath);
        if (buffer.length <= 500 * 1024) {
          content = buffer.toString("utf-8");
        } else {
          content = buffer.slice(0, 500 * 1024).toString("utf-8") + "\n\n[Content truncated - file too large]";
        }
      } catch (error) {
        console.error("Failed to read file:", error);
      }
    }
    return {
      name: fileName,
      path: filePath,
      size,
      content
    };
  });
  ipcMain.handle("file:copyToWorkspace", async (_, sourcePath, workspacePath) => {
    const { basename: basename2 } = await import("path");
    const { exec } = await import("child_process");
    const { promisify } = await import("util");
    const execAsync = promisify(exec);
    try {
      const fileName = basename2(sourcePath);
      const timestamp = Date.now();
      const uniqueFileName = `${timestamp}-${fileName}`;
      const containerAttachmentsPath = "/workspace/.attachments/";
      const containerFilePath = `${containerAttachmentsPath}${uniqueFileName}`;
      await execAsync(`docker exec legal-cowork-sandbox mkdir -p ${containerAttachmentsPath}`);
      await execAsync(`docker cp "${sourcePath}" legal-cowork-sandbox:${containerFilePath}`);
      console.log(`File copied to container: ${containerFilePath}`);
      return `.attachments/${uniqueFileName}`;
    } catch (error) {
      console.error("Failed to copy file to container workspace:", error);
      return null;
    }
  });
  ipcMain.handle("file:readContent", async (_, filePath) => {
    const { readFile } = await import("fs/promises");
    const { exec } = await import("child_process");
    const { promisify } = await import("util");
    const execAsync = promisify(exec);
    try {
      if (filePath.startsWith("/workspace/")) {
        try {
          const { stdout } = await execAsync(`docker exec legal-cowork-sandbox cat "${filePath}"`, {
            maxBuffer: 1024 * 1024,
            // 1MB buffer
            encoding: "utf-8"
          });
          if (stdout.length > 500 * 1024) {
            return stdout.slice(0, 500 * 1024) + "\n\n[Content truncated - file too large for preview]";
          }
          return stdout;
        } catch (dockerError) {
          console.error("Failed to read from Docker, trying local:", dockerError);
        }
      }
      const content = await readFile(filePath, "utf-8");
      if (content.length > 500 * 1024) {
        return content.slice(0, 500 * 1024) + "\n\n[Content truncated - file too large for preview]";
      }
      return content;
    } catch (error) {
      console.error("Failed to read file:", error);
      return null;
    }
  });
  ipcMain.handle("file:readFromDocker", async (_, containerPath) => {
    const { exec } = await import("child_process");
    const { promisify } = await import("util");
    const execAsync = promisify(exec);
    try {
      const { stdout } = await execAsync(`docker exec legal-cowork-sandbox cat "${containerPath}"`, {
        maxBuffer: 1024 * 1024,
        encoding: "utf-8"
      });
      if (stdout.length > 500 * 1024) {
        return stdout.slice(0, 500 * 1024) + "\n\n[Content truncated - file too large for preview]";
      }
      return stdout;
    } catch (error) {
      console.error("Failed to read from Docker:", error);
      return null;
    }
  });
  ipcMain.handle("file:downloadFromDocker", async (_, containerPath, workspacePath) => {
    const { exec } = await import("child_process");
    const { promisify } = await import("util");
    const { join: join2, basename: basename2 } = await import("path");
    const { mkdir, stat } = await import("fs/promises");
    const execAsync = promisify(exec);
    try {
      const outfileDir = join2(workspacePath, "outfile");
      await mkdir(outfileDir, { recursive: true });
      const filename = basename2(containerPath);
      const localPath = join2(outfileDir, filename);
      await execAsync(`docker cp legal-cowork-sandbox:${containerPath} "${localPath}"`);
      const stats = await stat(localPath);
      return {
        localPath,
        relativePath: `outfile/${filename}`,
        size: stats.size
      };
    } catch (error) {
      console.error("Failed to download from Docker:", error);
      return null;
    }
  });
  ipcMain.handle("file:listDocker", async (_, containerPath) => {
    const { exec } = await import("child_process");
    const { promisify } = await import("util");
    const execAsync = promisify(exec);
    try {
      const { stdout } = await execAsync(`docker exec legal-cowork-sandbox ls -la "${containerPath}"`, {
        encoding: "utf-8"
      });
      return stdout;
    } catch (error) {
      console.error("Failed to list Docker directory:", error);
      return null;
    }
  });
  ipcMain.handle("file:openInEditor", async (_, filePath) => {
    const { shell: shell2 } = await import("electron");
    return shell2.openPath(filePath);
  });
  ipcMain.handle("file:revealInFolder", async (_, filePath) => {
    const { shell: shell2 } = await import("electron");
    shell2.showItemInFolder(filePath);
  });
  ipcMain.handle("config:providers", async () => {
    if (!opencodeService) throw new Error("OpenCode service not initialized");
    return opencodeService.getProviders();
  });
  ipcMain.handle("config:isServiceReady", async () => {
    if (!opencodeService) return false;
    try {
      const ready = await opencodeService.testConnection();
      if (ready) {
        console.log("OpenCode server is ready");
      }
      return ready;
    } catch {
      return false;
    }
  });
  ipcMain.handle("config:setAuth", async (_, { providerId, apiKey, baseUrl }) => {
    if (!opencodeService) throw new Error("OpenCode service not initialized");
    return opencodeService.setAuth(providerId, apiKey, baseUrl);
  });
  ipcMain.handle("config:testConnection", async () => {
    if (!opencodeService) return false;
    return opencodeService.testConnection();
  });
  ipcMain.handle("config:getApiKeys", async () => {
    return database.getApiKeys();
  });
  ipcMain.handle("config:saveApiKeys", async (_, { apiKeys, baseUrls }) => {
    return database.saveApiKeys(apiKeys, baseUrls);
  });
  ipcMain.handle("app:getPath", (_, name) => {
    return app.getPath(name);
  });
  ipcMain.handle("agent:list", async () => {
    return database.getConfigurableAgents();
  });
  ipcMain.handle("agent:get", async (_, agentId) => {
    return database.getConfigurableAgent(agentId);
  });
  ipcMain.handle("agent:active", async () => {
    return database.getActiveConfigurableAgents();
  });
  ipcMain.handle("agent:save", async (_, agent) => {
    return database.saveConfigurableAgent(agent);
  });
  ipcMain.handle("agent:delete", async (_, agentId) => {
    return database.deleteConfigurableAgent(agentId);
  });
  ipcMain.handle("agent:updateStatus", async (_, agentId, status) => {
    return database.updateConfigurableAgentStatus(agentId, status);
  });
  ipcMain.handle("permission:grant", async (_, path2, level, sessionId) => {
    const manager = getPermissionManager();
    const permission = manager.grantAccess(path2, level, sessionId);
    mainWindow?.webContents.send("permission:changed", {
      type: "granted",
      permission
    });
    return permission;
  });
  ipcMain.handle("permission:revoke", async (_, path2) => {
    const manager = getPermissionManager();
    manager.revokeAccess(path2);
    mainWindow?.webContents.send("permission:changed", {
      type: "revoked",
      path: path2
    });
  });
  ipcMain.handle("permission:update", async (_, path2, newLevel) => {
    const manager = getPermissionManager();
    const permission = manager.updateAccessLevel(path2, newLevel);
    if (permission) {
      mainWindow?.webContents.send("permission:changed", {
        type: "updated",
        permission
      });
    }
    return permission;
  });
  ipcMain.handle("permission:list", async () => {
    const manager = getPermissionManager();
    return manager.getPermissions();
  });
  ipcMain.handle("permission:check", async (_, path2, operation) => {
    const manager = getPermissionManager();
    return manager.checkAccess(path2, operation);
  });
  ipcMain.handle("permission:validate", async (_, path2) => {
    const manager = getPermissionManager();
    return manager.validatePath(path2);
  });
  ipcMain.handle("permission:request", async (_, path2, level, reason) => {
    const manager = getPermissionManager();
    const request = manager.createRequest(path2, level, reason);
    mainWindow?.webContents.send("permission:request", request);
    return request;
  });
  ipcMain.handle("permission:resolve", async (_, requestId, granted, grantedLevel) => {
    const manager = getPermissionManager();
    return manager.resolveRequest(requestId, granted, grantedLevel);
  });
  ipcMain.handle("permission:pending", async () => {
    const manager = getPermissionManager();
    return manager.getPendingRequests();
  });
  ipcMain.handle("permission:clear", async () => {
    const manager = getPermissionManager();
    manager.clearAll();
    mainWindow?.webContents.send("permission:changed", {
      type: "cleared"
    });
  });
  ipcMain.handle("permission:getMountable", async () => {
    const manager = getPermissionManager();
    return manager.getMountableFolders();
  });
  ipcMain.handle("permission:selectFolder", async (_, defaultLevel = "read-write") => {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ["openDirectory"],
      title: "Select Folder to Grant Access"
    });
    if (result.canceled || !result.filePaths[0]) {
      return null;
    }
    const folderPath = result.filePaths[0];
    return {
      path: folderPath,
      suggestedLevel: defaultLevel
    };
  });
  ipcMain.handle("permission:applyToDocker", async () => {
    const manager = getPermissionManager();
    const mountableFolders = manager.getMountableFolders();
    const folderMounts = mountableFolders.map((f) => ({
      path: f.path,
      accessLevel: f.accessLevel
    }));
    const status = await dockerController.getStatus();
    if (status !== "running") {
      console.log("[Permission] Docker not running, mounts will be applied on next start");
      return { applied: false, reason: "Docker not running" };
    }
    try {
      const newPort = await dockerController.restartWithNewMounts(folderMounts);
      if (newPort) {
        const serverUrl = `http://localhost:${newPort}`;
        opencodeService = new OpenCodeService(serverUrl);
        eventStreamService = new EventStreamService(serverUrl);
        if (mainWindow) {
          eventStreamService.subscribe((event) => {
            mainWindow?.webContents.send("session:event", event);
          }).catch((err) => {
            console.error("Event stream subscription failed:", err);
          });
        }
        return { applied: true, newPort };
      }
      return { applied: false, reason: "No changes needed" };
    } catch (error) {
      console.error("[Permission] Failed to apply mounts:", error);
      return { applied: false, reason: String(error) };
    }
  });
}
app.whenReady().then(async () => {
  electronApp.setAppUserModelId("com.legalcowork.app");
  app.on("browser-window-created", (_, window) => {
    optimizer.watchWindowShortcuts(window);
  });
  await initializeServices();
  setupIpcHandlers();
  createWindow();
  app.on("activate", function() {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on("window-all-closed", async () => {
  await dockerController.stopContainer();
  if (process.platform !== "darwin") {
    app.quit();
  }
});
app.on("before-quit", async () => {
  await dockerController.stopContainer();
});
