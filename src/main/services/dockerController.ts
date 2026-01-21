import Docker from 'dockerode'
import { app } from 'electron'
import { join, basename } from 'path'
import type { AccessLevel } from '@shared/types/permission'

const docker = new Docker()
const CONTAINER_NAME = 'legal-cowork-sandbox'
const IMAGE_NAME = 'legal-cowork:latest'

// Folder mount configuration
export interface FolderMount {
  path: string
  accessLevel: AccessLevel
  containerPath?: string  // Optional custom mount point
}

export class DockerController {
  private container: Docker.Container | null = null
  private mountedFolders: FolderMount[] = []
  private currentProjectPath: string | null = null

  async checkDocker(): Promise<boolean> {
    try {
      await docker.ping()
      return true
    } catch {
      return false
    }
  }

  async buildImage(): Promise<void> {
    const dockerfilePath = app.isPackaged
      ? join(process.resourcesPath, 'docker')
      : join(__dirname, '../../docker')

    const stream = await docker.buildImage(
      {
        context: dockerfilePath,
        src: ['Dockerfile', 'entrypoint.sh']
      },
      { t: IMAGE_NAME }
    )

    await new Promise<void>((resolve, reject) => {
      docker.modem.followProgress(
        stream,
        (err) => {
          if (err) reject(err)
          else resolve()
        },
        (event) => {
          if (event.stream) {
            console.log(event.stream.trim())
          }
        }
      )
    })
  }

  /**
   * Start container with project path and optional additional folder mounts
   */
  async startContainer(
    projectPath: string,
    envVars: Record<string, string> = {},
    additionalFolders: FolderMount[] = []
  ): Promise<string> {
    const outputPath = join(app.getPath('userData'), 'output')
    this.currentProjectPath = projectPath

    // Check if container already exists
    try {
      const existing = docker.getContainer(CONTAINER_NAME)
      const info = await existing.inspect()

      if (info.State.Running) {
        // If container is running with old env vars, we need to recreate it
        // For now, just return the existing port
        this.container = existing
        const port = info.NetworkSettings.Ports['4096/tcp']?.[0]?.HostPort
        return port || '4096'
      }

      // Container exists but not running - remove it to recreate with new env vars
      await existing.remove()
    } catch {
      // Container doesn't exist, create new one
    }

    // Check if image exists, build if not
    const images = await docker.listImages()
    const hasImage = images.some((img) => img.RepoTags?.includes(IMAGE_NAME))

    if (!hasImage) {
      console.log('Building Docker image...')
      await this.buildImage()
    }

    // Convert env vars to Docker format
    const envArray = Object.entries(envVars).map(([key, value]) => `${key}=${value}`)

    // Build mount bindings
    const binds = this.buildMountBindings(projectPath, outputPath, additionalFolders)
    this.mountedFolders = additionalFolders

    console.log('[Docker] Mount bindings:', binds)

    // Create new container with environment variables
    // Mount user's project directory to /workspace for file access
    // Mount output directory for deliverables
    // Mount additional authorized folders to /mnt/[folder-name]
    this.container = await docker.createContainer({
      Image: IMAGE_NAME,
      name: CONTAINER_NAME,
      ExposedPorts: { '4096/tcp': {} },
      Env: envArray,
      HostConfig: {
        PortBindings: {
          '4096/tcp': [{ HostPort: '0' }] // Random available port
        },
        Binds: binds,
        Memory: 4 * 1024 * 1024 * 1024, // 4GB
        CpuQuota: 200000, // 2 CPU cores
        NetworkMode: 'bridge',
        SecurityOpt: ['no-new-privileges']
      }
    })

    await this.container.start()

    // Wait for OpenCode server to be ready
    await this.waitForServer()

    const info = await this.container.inspect()
    return info.NetworkSettings.Ports['4096/tcp']?.[0]?.HostPort || '4096'
  }

  /**
   * Build mount bindings array for Docker container
   */
  private buildMountBindings(
    projectPath: string,
    outputPath: string,
    additionalFolders: FolderMount[]
  ): string[] {
    const binds: string[] = [
      `${projectPath}:/workspace:rw`,
      `${outputPath}:/output:rw`
    ]

    // Add additional folder mounts
    // Each folder is mounted to /mnt/[sanitized-folder-name]
    const usedNames = new Set<string>()

    for (const folder of additionalFolders) {
      // Skip if already mounted as workspace
      if (folder.path === projectPath) continue

      // Generate unique container path
      let containerPath = folder.containerPath
      if (!containerPath) {
        let baseName = this.sanitizeFolderName(basename(folder.path))
        let name = baseName
        let counter = 1

        while (usedNames.has(name)) {
          name = `${baseName}-${counter}`
          counter++
        }
        usedNames.add(name)
        containerPath = `/mnt/${name}`
      }

      // Determine mount mode based on access level
      const mode = folder.accessLevel === 'read' ? 'ro' : 'rw'
      binds.push(`${folder.path}:${containerPath}:${mode}`)

      console.log(`[Docker] Mounting ${folder.path} to ${containerPath} (${mode})`)
    }

    return binds
  }

  /**
   * Sanitize folder name for use in container path
   */
  private sanitizeFolderName(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      || 'folder'
  }

  /**
   * Restart container with updated folder mounts
   * This is called when permissions change
   */
  async restartWithNewMounts(newFolders: FolderMount[]): Promise<string | null> {
    if (!this.currentProjectPath) {
      console.error('[Docker] Cannot restart: no project path stored')
      return null
    }

    // Check if mounts have actually changed
    if (this.areMountsEqual(this.mountedFolders, newFolders)) {
      console.log('[Docker] Mounts unchanged, no restart needed')
      return null
    }

    console.log('[Docker] Restarting container with new folder mounts...')

    // Get current environment variables before stopping
    let currentEnv: string[] = []
    if (this.container) {
      try {
        const info = await this.container.inspect()
        currentEnv = info.Config.Env || []
      } catch (error) {
        console.error('[Docker] Failed to get current env:', error)
      }
    }

    // Stop and remove current container
    await this.stopContainer()

    // Wait a bit for cleanup
    await new Promise(resolve => setTimeout(resolve, 1000))

    // Convert env array back to object
    const envVars: Record<string, string> = {}
    for (const env of currentEnv) {
      const [key, ...valueParts] = env.split('=')
      if (key) {
        envVars[key] = valueParts.join('=')
      }
    }

    // Start with new mounts
    return this.startContainer(this.currentProjectPath, envVars, newFolders)
  }

  /**
   * Check if two mount configurations are equal
   */
  private areMountsEqual(a: FolderMount[], b: FolderMount[]): boolean {
    if (a.length !== b.length) return false

    const sortedA = [...a].sort((x, y) => x.path.localeCompare(y.path))
    const sortedB = [...b].sort((x, y) => x.path.localeCompare(y.path))

    for (let i = 0; i < sortedA.length; i++) {
      if (sortedA[i].path !== sortedB[i].path ||
          sortedA[i].accessLevel !== sortedB[i].accessLevel) {
        return false
      }
    }

    return true
  }

  /**
   * Get currently mounted folders
   */
  getMountedFolders(): FolderMount[] {
    return [...this.mountedFolders]
  }

  /**
   * Get current project path
   */
  getProjectPath(): string | null {
    return this.currentProjectPath
  }

  private async waitForServer(maxAttempts = 30): Promise<void> {
    for (let i = 0; i < maxAttempts; i++) {
      try {
        const info = await this.container!.inspect()
        const port = info.NetworkSettings.Ports['4096/tcp']?.[0]?.HostPort

        // OpenCode doesn't have a /health endpoint, check /config/providers instead
        const response = await fetch(`http://localhost:${port}/config/providers`)
        if (response.ok) {
          console.log('OpenCode server is ready')
          return
        }
      } catch {
        // Server not ready yet
      }
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
    throw new Error('OpenCode server failed to start')
  }

  async stopContainer(): Promise<void> {
    if (this.container) {
      try {
        await this.container.stop()
        await this.container.remove()
      } catch {
        // Container might already be stopped or removed
      }
      this.container = null
    }
    this.mountedFolders = []
  }

  async getStatus(): Promise<'running' | 'stopped' | 'not_found'> {
    try {
      const container = docker.getContainer(CONTAINER_NAME)
      const info = await container.inspect()
      return info.State.Running ? 'running' : 'stopped'
    } catch {
      return 'not_found'
    }
  }

  async exec(command: string[]): Promise<string> {
    if (!this.container) {
      throw new Error('Container not running')
    }

    const exec = await this.container.exec({
      Cmd: command,
      AttachStdout: true,
      AttachStderr: true
    })

    const stream = await exec.start({ Detach: false })

    return new Promise((resolve, reject) => {
      let output = ''
      stream.on('data', (chunk: Buffer) => {
        output += chunk.toString()
      })
      stream.on('end', () => resolve(output))
      stream.on('error', reject)
    })
  }
}
