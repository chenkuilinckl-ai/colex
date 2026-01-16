import { createOpencodeClient } from '@opencode-ai/sdk'
import type { Session, Message, Part } from '@opencode-ai/sdk'

export class OpenCodeService {
  private client: ReturnType<typeof createOpencodeClient>

  constructor(serverUrl: string) {
    this.client = createOpencodeClient({
      baseUrl: serverUrl,
      throwOnError: false
    })
  }

  async createSession(title?: string): Promise<Session> {
    const result = await this.client.session.create({
      body: { title: title || 'New Task' }
    })

    if (result.error) {
      throw new Error(`Failed to create session: ${JSON.stringify(result.error)}`)
    }

    return result.data!
  }

  async listSessions(): Promise<Session[]> {
    const result = await this.client.session.list()

    if (result.error) {
      throw new Error(`Failed to list sessions: ${JSON.stringify(result.error)}`)
    }

    return result.data || []
  }

  async getSession(sessionId: string): Promise<Session> {
    const result = await this.client.session.get({
      path: { id: sessionId }
    })

    if (result.error) {
      throw new Error(`Failed to get session: ${JSON.stringify(result.error)}`)
    }

    return result.data!
  }

  async sendMessage(
    sessionId: string,
    message: string,
    modelId: string,
    providerId: string
  ): Promise<void> {
    const result = await this.client.session.chat({
      path: { id: sessionId },
      body: {
        modelID: modelId,
        providerID: providerId,
        parts: [{ type: 'text', text: message }]
      }
    })

    if (result.error) {
      throw new Error(`Failed to send message: ${JSON.stringify(result.error)}`)
    }
  }

  async injectContext(sessionId: string, context: string): Promise<void> {
    // Inject context without triggering a response
    const result = await this.client.session.chat({
      path: { id: sessionId },
      body: {
        parts: [{ type: 'text', text: context }],
        // Note: noReply might need to be handled differently based on SDK version
      }
    })

    if (result.error) {
      throw new Error(`Failed to inject context: ${JSON.stringify(result.error)}`)
    }
  }

  async getMessages(sessionId: string): Promise<Array<{ info: Message; parts: Part[] }>> {
    const result = await this.client.session.messages({
      path: { id: sessionId }
    })

    if (result.error) {
      throw new Error(`Failed to get messages: ${JSON.stringify(result.error)}`)
    }

    return result.data || []
  }

  async abortSession(sessionId: string): Promise<void> {
    const result = await this.client.session.abort({
      path: { id: sessionId }
    })

    if (result.error) {
      throw new Error(`Failed to abort session: ${JSON.stringify(result.error)}`)
    }
  }

  async deleteSession(sessionId: string): Promise<void> {
    const result = await this.client.session.delete({
      path: { id: sessionId }
    })

    if (result.error) {
      throw new Error(`Failed to delete session: ${JSON.stringify(result.error)}`)
    }
  }

  async getProviders(): Promise<{ providers: any[]; default: Record<string, string> }> {
    const result = await this.client.config.providers()

    if (result.error) {
      throw new Error(`Failed to get providers: ${JSON.stringify(result.error)}`)
    }

    return result.data!
  }

  async searchFiles(query: string, type: 'file' | 'directory' = 'file'): Promise<string[]> {
    const result = await this.client.find.files({
      query: { query, type }
    })

    if (result.error) {
      throw new Error(`Failed to search files: ${JSON.stringify(result.error)}`)
    }

    return result.data || []
  }

  async readFile(path: string): Promise<string> {
    const result = await this.client.file.read({
      query: { path }
    })

    if (result.error) {
      throw new Error(`Failed to read file: ${JSON.stringify(result.error)}`)
    }

    return result.data?.content || ''
  }

  async getFileStatus(): Promise<any[]> {
    const result = await this.client.file.status({})

    if (result.error) {
      throw new Error(`Failed to get file status: ${JSON.stringify(result.error)}`)
    }

    return result.data || []
  }
}
