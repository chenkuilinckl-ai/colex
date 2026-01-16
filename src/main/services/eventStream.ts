import { createOpencodeClient } from '@opencode-ai/sdk'
import type { EventListResponse } from '@opencode-ai/sdk'

type EventHandler = (event: EventListResponse) => void

export class EventStreamService {
  private client: ReturnType<typeof createOpencodeClient>
  private abortController: AbortController | null = null
  private isSubscribed = false

  constructor(serverUrl: string) {
    this.client = createOpencodeClient({
      baseUrl: serverUrl,
      throwOnError: false
    })
  }

  async subscribe(handler: EventHandler): Promise<void> {
    if (this.isSubscribed) {
      console.warn('Already subscribed to event stream')
      return
    }

    this.abortController = new AbortController()
    this.isSubscribed = true

    try {
      const stream = await this.client.event.list()

      for await (const event of stream) {
        if (!this.isSubscribed) break
        handler(event)
      }
    } catch (error) {
      if (this.isSubscribed) {
        console.error('Event stream error:', error)
        // Attempt to reconnect after a delay
        setTimeout(() => {
          if (this.isSubscribed) {
            this.subscribe(handler)
          }
        }, 5000)
      }
    }
  }

  unsubscribe(): void {
    this.isSubscribed = false
    this.abortController?.abort()
    this.abortController = null
  }
}

// Event type guards for UI handling
export function isSessionEvent(event: EventListResponse): boolean {
  return event.type.startsWith('session.')
}

export function isMessageEvent(event: EventListResponse): boolean {
  return event.type.startsWith('message.')
}

export function isFileEvent(event: EventListResponse): boolean {
  return event.type.startsWith('file.')
}

export function isPermissionEvent(event: EventListResponse): boolean {
  return event.type === 'permission.updated'
}

// Event data extractors
export function getEventSessionId(event: EventListResponse): string | null {
  const props = event.properties as any
  return props?.sessionID || props?.session?.id || null
}

export function getEventMessageId(event: EventListResponse): string | null {
  const props = event.properties as any
  return props?.messageID || props?.message?.id || null
}
