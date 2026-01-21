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
    providerId: string,
    systemPrompt?: string
  ): Promise<void> {
    // Use session.prompt() with correct parameter structure
    const body: any = {
      model: {
        providerID: providerId,
        modelID: modelId
      },
      parts: [{ type: 'text', text: message }]
    }

    // Add system prompt if provided
    if (systemPrompt) {
      body.system = systemPrompt
    }

    const result = await this.client.session.prompt({
      path: { id: sessionId },
      body
    })

    if (result.error) {
      throw new Error(`Failed to send message: ${JSON.stringify(result.error)}`)
    }
  }

  async injectContext(sessionId: string, context: string): Promise<void> {
    // Inject context without triggering a response using noReply flag
    const result = await this.client.session.prompt({
      path: { id: sessionId },
      body: {
        parts: [{ type: 'text', text: context }],
        noReply: true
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

  async setAuth(providerId: string, apiKey: string, baseUrl?: string): Promise<void> {
    const body: any = { type: 'api', key: apiKey }
    if (baseUrl) {
      body.baseURL = baseUrl
    }

    const result = await this.client.auth.set({
      path: { id: providerId },
      body
    })

    if (result.error) {
      throw new Error(`Failed to set auth: ${JSON.stringify(result.error)}`)
    }
  }

  async testConnection(): Promise<boolean> {
    try {
      const result = await this.client.config.providers()
      return !result.error
    } catch {
      return false
    }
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

  // Question API methods for interactive tool questions
  async listQuestions(): Promise<any[]> {
    const result = await this.client.question.list()

    if (result.error) {
      throw new Error(`Failed to list questions: ${JSON.stringify(result.error)}`)
    }

    return result.data || []
  }

  async replyQuestion(requestId: string, answers: string[][]): Promise<boolean> {
    // SDK expects answers as Array<Array<string>> - each inner array is answers for one question
    const result = await this.client.question.reply({
      path: { requestID: requestId },
      body: { answers }
    })

    if (result.error) {
      console.error('[OpenCodeService] Question reply error:', result.error)
      throw new Error(`Failed to reply to question: ${JSON.stringify(result.error)}`)
    }

    console.log('[OpenCodeService] Question reply success:', result.data)
    return result.data === true
  }

  async rejectQuestion(requestId: string): Promise<boolean> {
    const result = await this.client.question.reject({
      path: { requestID: requestId }
    })

    if (result.error) {
      throw new Error(`Failed to reject question: ${JSON.stringify(result.error)}`)
    }

    return result.data === true
  }

  // MCP API methods
  async getMCPStatus(): Promise<Record<string, any>[]> {
    try {
      const result = await this.client.mcp.status()

      if (result.error) {
        console.warn('Failed to get MCP status:', result.error)
        return []
      }

      console.log('MCP status:', JSON.stringify(result.data, null, 2))
      return result.data || []
    } catch (error) {
      console.warn('Failed to get MCP status:', error)
      return []
    }
  }

  async addMCPServer(name: string, config: Record<string, any>): Promise<boolean> {
    try {
      console.log('Adding MCP server:', name, JSON.stringify(config, null, 2))

      // API expects: { name: string, config: { type, command, enabled, ... } }
      const result = await this.client.mcp.add({
        body: {
          name,
          config
        }
      })

      if (result.error) {
        console.error('Failed to add MCP server:', result.error)
        return false
      }

      console.log('MCP server added successfully:', name)

      // After adding, try to connect immediately
      const connectResult = await this.connectMCPServer(name)
      console.log('MCP server connect result:', connectResult)

      return true
    } catch (error) {
      console.error('Failed to add MCP server:', error)
      return false
    }
  }

  async connectMCPServer(name: string): Promise<boolean> {
    try {
      const result = await this.client.mcp.connect({
        path: { name }
      })

      if (result.error) {
        console.error('Failed to connect MCP server:', result.error)
        return false
      }

      return true
    } catch (error) {
      console.error('Failed to connect MCP server:', error)
      return false
    }
  }

  async disconnectMCPServer(name: string): Promise<boolean> {
    try {
      const result = await this.client.mcp.disconnect({
        path: { name }
      })

      if (result.error) {
        console.error('Failed to disconnect MCP server:', result.error)
        return false
      }

      return true
    } catch (error) {
      console.error('Failed to disconnect MCP server:', error)
      return false
    }
  }

  // Legacy config-based MCP methods (for backward compatibility)
  async getMCPConfig(): Promise<Record<string, any> | null> {
    try {
      const result = await this.client.config.get()

      if (result.error) {
        console.warn('Failed to get MCP config:', result.error)
        return null
      }

      return result.data?.mcp || null
    } catch (error) {
      console.warn('Failed to get MCP config:', error)
      return null
    }
  }

  async updateMCPConfig(mcp: Record<string, any>): Promise<void> {
    const result = await this.client.config.update({
      body: { mcp }
    })

    if (result.error) {
      throw new Error(`Failed to update MCP config: ${JSON.stringify(result.error)}`)
    }
  }
}
