import Docker from 'dockerode'
import { app } from 'electron'
import { join } from 'path'

const docker = new Docker()
const CONTAINER_NAME = 'legal-cowork-sandbox'
const IMAGE_NAME = 'legal-cowork:latest'

export class DockerController {
  private container: Docker.Container | null = null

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
      : join(__dirname, '../../../docker')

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

  async startContainer(projectPath: string): Promise<string> {
    const outputPath = join(app.getPath('userData'), 'output')

    // Check if container already exists
    try {
      const existing = docker.getContainer(CONTAINER_NAME)
      const info = await existing.inspect()

      if (info.State.Running) {
        this.container = existing
        const port = info.NetworkSettings.Ports['4096/tcp']?.[0]?.HostPort
        return port || '4096'
      }

      // Container exists but not running, start it
      await existing.start()
      this.container = existing
      const updatedInfo = await existing.inspect()
      return updatedInfo.NetworkSettings.Ports['4096/tcp']?.[0]?.HostPort || '4096'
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

    // Create new container
    this.container = await docker.createContainer({
      Image: IMAGE_NAME,
      name: CONTAINER_NAME,
      ExposedPorts: { '4096/tcp': {} },
      HostConfig: {
        PortBindings: {
          '4096/tcp': [{ HostPort: '0' }] // Random available port
        },
        Binds: [`${projectPath}:/workspace:rw`, `${outputPath}:/output:rw`],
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

  private async waitForServer(maxAttempts = 30): Promise<void> {
    for (let i = 0; i < maxAttempts; i++) {
      try {
        const info = await this.container!.inspect()
        const port = info.NetworkSettings.Ports['4096/tcp']?.[0]?.HostPort
        const response = await fetch(`http://localhost:${port}/health`)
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
      } catch {
        // Container might already be stopped
      }
      this.container = null
    }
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
