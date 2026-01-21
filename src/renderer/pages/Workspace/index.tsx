import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react'
import { useParams, useLocation, useNavigate } from 'react-router-dom'
import { useSessionStore } from '../../stores/sessionStore'
import { useDockerStore } from '../../stores/dockerStore'
import { useInspectorStore, useIsPlanMode } from '../../stores/inspectorStore'
import { Icon } from '../../components/common/Icon'
import { PartRenderer, ToolGroupView } from '../../components/MessageParts'
import { groupTools, type ToolPart as ToolGroupPart, isInteractiveTool as checkInteractiveTool } from '../../utils/toolGrouping'
import { getMimeType, formatFileSize } from '../../utils/mimeType'
import { AgentStatusBar } from './AgentStatusBar'
import './Workspace.css'

// Use raw OpenCode parts directly
interface OpenCodePart {
  id: string
  sessionID?: string
  messageID?: string
  type: string
  [key: string]: any
}

interface Message {
  id: string
  role: 'user' | 'assistant'
  parts: OpenCodePart[]
  timestamp: Date
}

interface ToolCall {
  id: string
  name: string
  state: 'pending' | 'running' | 'completed' | 'error'
  input?: Record<string, any>
  output?: string
}

interface FileChange {
  id: number
  session_id: string
  file_path: string
  change_type: 'created' | 'modified' | 'deleted'
  snapshot: string | null
  created_at: string
}

export function Workspace() {
  const { sessionId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [messages, setMessages] = useState<Message[]>([])
  const [currentTools, setCurrentTools] = useState<ToolCall[]>([])
  const [fileChanges, setFileChanges] = useState<FileChange[]>([])
  const [input, setInput] = useState('')
  const [isRunning, setIsRunning] = useState(false)
  const [activeTab, setActiveTab] = useState<'chat' | 'files'>('chat')
  const [showModelSelector, setShowModelSelector] = useState(false)
  const [isSwitchingWorkspace, setIsSwitchingWorkspace] = useState(false)
  const [attachedFiles, setAttachedFiles] = useState<Array<{ name: string; path: string; size: number; content?: string }>>([])
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const initialMessageSentRef = useRef(false)
  const sendingRef = useRef(false)

  const { currentSession, selectSession, updateSessionStatus } = useSessionStore()
  const {
    providers,
    selectedProviderId,
    selectedModelId,
    setSelectedModel,
    serviceReady,
    loadProviders,
    containerWorkspacePath,
    restartWithWorkspace,
    dockerStatus
  } = useDockerStore()

  // Get inspector store actions (needed for data loading)
  const { handleEvent: inspectorHandleEvent, setActiveSession } = useInspectorStore()
  const isPlanMode = useIsPlanMode()

  // Get current selected model info
  const selectedProvider = providers.find(p => p.id === selectedProviderId)
  const selectedModel = selectedProvider?.models?.find(m => m.id === selectedModelId)
  const modelDisplayName = selectedModel?.name || selectedModelId || 'Select model'

  // Load providers when service is ready
  useEffect(() => {
    if (serviceReady && providers.length === 0) {
      loadProviders()
    }
  }, [serviceReady])

  const handleSelectModel = (providerId: string, modelId: string) => {
    setSelectedModel(providerId, modelId)
    setShowModelSelector(false)
  }

  // Load existing data when session changes
  useEffect(() => {
    // First set the active session (clears old data)
    setActiveSession(sessionId || null)

    if (sessionId) {
      // Load file changes - both to local state and inspector store
      window.electronAPI.fileChange.list(sessionId).then((changes) => {
        setFileChanges(changes)
        // Also load into inspector store for Context panel
        const storeChanges = changes.map((c: any) => ({
          id: c.id,
          sessionId: c.session_id,
          path: c.file_path,
          changeType: c.change_type,
          timestamp: new Date(c.created_at).getTime()
        }))
        useInspectorStore.setState({ fileChanges: storeChanges })
      }).catch(console.error)

      // Load tool calls - both to local state and inspector store
      window.electronAPI.toolCall.list(sessionId).then((tools) => {
        const mappedTools = tools.map((t: any) => ({
          id: t.id,
          name: t.tool_name,
          state: t.state,
          input: t.input,
          output: t.output
        }))
        setCurrentTools(mappedTools)
        // Also load into inspector store for Context panel
        const storeTools = tools.map((t: any) => ({
          id: t.id,
          sessionId: t.session_id,
          tool: t.tool_name,
          status: t.state || 'completed',
          title: t.tool_name,
          startTime: new Date(t.created_at).getTime(),
          endTime: new Date(t.created_at).getTime()
        }))
        useInspectorStore.setState({ toolUsage: storeTools })
      }).catch(console.error)

      // Load message history from database
      window.electronAPI.message.list(sessionId).then((savedMessages) => {
        if (savedMessages && savedMessages.length > 0) {
          const loadedMessages: Message[] = savedMessages.map((msg: any) => ({
            id: msg.id,
            role: msg.role as 'user' | 'assistant',
            parts: JSON.parse(msg.content || '[]'),
            timestamp: new Date(msg.created_at)
          }))
          setMessages(loadedMessages)
        }
      }).catch(console.error)

      // Load todos history
      window.electronAPI.todo.list(sessionId).then((savedTodos) => {
        if (savedTodos && savedTodos.length > 0) {
          // Dispatch to inspector store (include activeForm from database)
          const todosForStore = savedTodos.map((t: any) => ({
            id: t.id,
            content: t.content,
            activeForm: t.active_form,  // Map snake_case from DB to camelCase
            status: t.status,
            priority: t.priority
          }))
          // We'll handle this through the inspector store
          inspectorHandleEvent({
            type: 'todo.updated',
            properties: { todos: todosForStore }
          })
        }
      }).catch(console.error)

      // Load artifacts history
      window.electronAPI.artifact.list(sessionId).then((savedArtifacts) => {
        if (savedArtifacts && savedArtifacts.length > 0) {
          const artifacts = savedArtifacts.map((artifact: any) => {
            const filename = artifact.file_path?.split('/').pop() || 'file'
            return {
              id: `db-${artifact.id}`,
              sessionId: artifact.session_id,
              type: 'file' as const,
              path: artifact.file_path,
              filename,
              mime: artifact.mime_type,
              timestamp: new Date(artifact.created_at).getTime()
            }
          })
          useInspectorStore.getState().loadArtifacts(artifacts)
        }
      }).catch(console.error)
    }
  }, [sessionId])

  useEffect(() => {
    if (sessionId) {
      selectSession(sessionId)
    }
  }, [sessionId])

  // Restore workspace path from session and restart container if needed
  useEffect(() => {
    const sessionWorkspace = currentSession?.project_path
    if (!sessionWorkspace) return

    // Check if we need to switch workspace
    if (containerWorkspacePath !== sessionWorkspace) {
      setIsSwitchingWorkspace(true)
      restartWithWorkspace(sessionWorkspace)
        .then((success) => {
          if (!success) {
            console.error('Failed to switch workspace')
          }
        })
        .finally(() => {
          setIsSwitchingWorkspace(false)
        })
    }
  }, [currentSession?.project_path, containerWorkspacePath, restartWithWorkspace])

  // Handle initial message from Home page
  useEffect(() => {
    const state = location.state as { initialMessage?: string } | null
    const initialMsg = state?.initialMessage

    if (initialMsg && sessionId && !initialMessageSentRef.current && !isRunning && !sendingRef.current) {
      initialMessageSentRef.current = true
      sendingRef.current = true

      // Clear the state immediately to prevent re-triggers
      window.history.replaceState({}, document.title)

      // Send the initial message
      const userMessage: Message = {
        id: Date.now().toString(),
        role: 'user',
        parts: [{ id: `user-${Date.now()}`, type: 'text', text: initialMsg }],
        timestamp: new Date()
      }

      setMessages([userMessage])
      setIsRunning(true)
      updateSessionStatus(sessionId, 'running')

      // Save to database
      window.electronAPI.message.save({
        id: userMessage.id,
        session_id: sessionId,
        role: 'user',
        content: JSON.stringify(userMessage.parts)
      }).catch(console.error)

      // Send to API
      window.electronAPI.session.chat({
        sessionId,
        message: initialMsg,
        modelId: selectedModelId || 'claude-3-5-sonnet-20241022',
        providerId: selectedProviderId || 'anthropic'
      }).catch((error) => {
        console.error('Failed to send initial message:', error)
        setIsRunning(false)
        updateSessionStatus(sessionId, 'error')
      }).finally(() => {
        // Reset sending flag
        sendingRef.current = false
      })
    }
  }, [location.state, sessionId, isRunning, selectedModelId, selectedProviderId, updateSessionStatus])

  // Subscribe to events
  useEffect(() => {
    const unsubscribe = window.electronAPI.session.onEvent((event: any) => {
      console.log('[Workspace] Event received:', event.type, JSON.stringify(event.properties || {}).slice(0, 200))

      // Dispatch to inspector store for Progress/Artifacts/Context panels
      inspectorHandleEvent(event)

      switch (event.type) {
        case 'message.created':
        case 'message.updated':
          // SDK uses properties.info for message data
          const msgInfo = event.properties?.info || event.properties?.message
          console.log('[Workspace] message event:', event.type, 'role:', msgInfo?.role, 'id:', msgInfo?.id)
          if (msgInfo?.role === 'assistant') {
            setMessages((prev) => {
              // Check if message already exists
              const existingIndex = prev.findIndex(m => m.id === msgInfo.id)
              if (existingIndex >= 0) {
                // Update existing message
                return prev
              }
              console.log('[Workspace] Adding new assistant message:', msgInfo.id)
              // Add new message
              return [
                ...prev,
                {
                  id: msgInfo.id,
                  role: 'assistant',
                  parts: [],
                  timestamp: new Date()
                }
              ]
            })
          }
          break

        case 'message.part.updated':
          const part = event.properties?.part
          if (part) {
            console.log('[Workspace] part.updated:', part.type, 'messageID:', part.messageID)

            // Store raw OpenCode part directly
            setMessages((prev) => {
              // Find message by ID if available, otherwise find last assistant message
              let targetIndex = -1
              if (part.messageID) {
                targetIndex = prev.findIndex((m: Message) => m.id === part.messageID)
              } else {
                // Find last assistant message (ES2023 findLastIndex fallback)
                for (let i = prev.length - 1; i >= 0; i--) {
                  if (prev[i].role === 'assistant') {
                    targetIndex = i
                    break
                  }
                }
              }

              if (targetIndex < 0) {
                console.log('[Workspace] No matching message found for part, messageID:', part.messageID)
                return prev
              }

              const targetMsg = prev[targetIndex]
              const existingPartIndex = targetMsg.parts.findIndex((p: any) => p.id === part.id)

              if (existingPartIndex >= 0) {
                // Update existing part with raw OpenCode data
                const updatedParts = [...targetMsg.parts]
                updatedParts[existingPartIndex] = { ...part }
                const updated = [...prev]
                updated[targetIndex] = { ...targetMsg, parts: updatedParts }
                return updated
              } else {
                // Add new part (raw OpenCode part)
                console.log('[Workspace] Adding new part:', part.type)
                const updated = [...prev]
                updated[targetIndex] = { ...targetMsg, parts: [...targetMsg.parts, { ...part }] }
                return updated
              }
            })

            // Track tool calls for Context panel
            if (part.type === 'tool' && sessionId) {
              const toolState = part.state || {}
              const toolCall = {
                id: part.callID || part.id,
                session_id: sessionId,
                message_id: part.messageID || '',
                tool_name: part.tool,
                tool_type: 'builtin' as const,
                state: toolState.status || 'running',
                input: toolState.input || {},
                output: toolState.output ? { result: toolState.output } : {},
                duration_ms: toolState.time ? (toolState.time.end - toolState.time.start) : null
              }

              // Save to database
              window.electronAPI.toolCall.save(toolCall).catch(console.error)

              setCurrentTools((prev) => {
                const existing = prev.find((t) => t.id === toolCall.id)
                if (existing) {
                  return prev.map((t) =>
                    t.id === toolCall.id ? { ...t, state: toolState.status, output: toolState.output } : t
                  )
                }
                return [
                  ...prev,
                  {
                    id: toolCall.id,
                    name: part.tool,
                    state: toolState.status || 'running',
                    input: toolState.input
                  }
                ]
              })
            }
          }
          break

        case 'session.updated':
        case 'session.status':
          const sessionStatus = event.properties?.session?.status || event.properties?.status
          if (sessionStatus === 'busy' || sessionStatus === 'running') {
            setIsRunning(true)
          } else if (sessionStatus === 'idle') {
            setIsRunning(false)
            setCurrentTools([])
            updateSessionStatus(sessionId!, 'idle')
          }
          break

        case 'session.idle':
          setIsRunning(false)
          setCurrentTools([])
          updateSessionStatus(sessionId!, 'idle')

          // Save all assistant messages to database when session completes
          setMessages((currentMessages) => {
            currentMessages
              .filter((m) => m.role === 'assistant' && m.parts.length > 0)
              .forEach((msg) => {
                window.electronAPI.message.save({
                  id: msg.id,
                  session_id: sessionId!,
                  role: 'assistant',
                  content: JSON.stringify(msg.parts)
                }).catch(console.error)
              })
            return currentMessages
          })
          break

        case 'session.error':
          setIsRunning(false)
          updateSessionStatus(sessionId!, 'error')
          break

        case 'file.updated':
        case 'file.created':
        case 'file.deleted':
          const fileEvent = event.properties
          if (fileEvent?.path && sessionId) {
            const changeType = event.type === 'file.created' ? 'created' :
                              event.type === 'file.deleted' ? 'deleted' : 'modified'

            const change = {
              session_id: sessionId,
              file_path: fileEvent.path,
              change_type: changeType,
              snapshot: null
            }

            // Save to database and update local state
            window.electronAPI.fileChange.save(change).then(() => {
              window.electronAPI.fileChange.list(sessionId).then(setFileChanges)
            })
          }
          break
      }
    })

    return () => unsubscribe()
  }, [sessionId])

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Pass raw OpenCode parts directly to PartRenderer
  // No transformation needed - PartRenderer handles all types

  // Handle file attachment
  const handleAttachFile = async () => {
    const result = await window.electronAPI.file.selectFile()
    if (result && currentSession?.project_path) {
      // Copy file to workspace .attachments directory
      const workspacePath = await window.electronAPI.file.copyToWorkspace(
        result.path,
        currentSession.project_path
      )

      if (workspacePath) {
        // Use workspace-relative path so AI can access it
        setAttachedFiles(prev => [...prev, {
          name: result.name,
          path: workspacePath,  // Relative path like .attachments/123-file.pdf
          size: result.size,
          content: result.content
        }])
      } else {
        console.error('Failed to copy file to workspace')
        alert('Failed to copy file to workspace. Please try again.')
      }
    } else if (result && !currentSession?.project_path) {
      alert('Please select a workspace folder first')
    }
  }

  const handleSendMessage = async (text: string) => {
    if (!text.trim() || !sessionId || isRunning || sendingRef.current) return

    // Set sending flag to prevent duplicate calls
    sendingRef.current = true

    // Build user message parts including attached files
    const messageParts: OpenCodePart[] = [
      { id: `user-${Date.now()}`, type: 'text', text }
    ]

    // Add attached files as parts for display
    attachedFiles.forEach((file, idx) => {
      messageParts.push({
        id: `file-${Date.now()}-${idx}`,
        type: 'file',
        filename: file.name,
        name: file.name,
        path: file.path,
        mime: getMimeType(file.name)
      } as any)
    })

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      parts: messageParts,
      timestamp: new Date()
    }
    setMessages((prev) => [...prev, userMessage])
    setInput('')
    setIsRunning(true)
    updateSessionStatus(sessionId, 'running')

    // Clear attached files after sending
    const filesToSend = [...attachedFiles]
    setAttachedFiles([])

    // Save user message to database
    window.electronAPI.message.save({
      id: userMessage.id,
      session_id: sessionId,
      role: 'user',
      content: JSON.stringify(userMessage.parts)
    }).catch(console.error)

    try {
      // Build message with file references (all files are now in workspace)
      let messageWithContext = text
      if (filesToSend.length > 0) {
        // All files are copied to workspace, provide simple references
        const fileReferences = filesToSend
          .map(f => `- ${f.name} at ${f.path}`)
          .join('\n')

        const filePrompt = `I have attached the following file(s). Please use the Read tool to analyze them:\n\n${fileReferences}\n\n`
        messageWithContext = `${filePrompt}${text}`
      }

      // Note: Skills are now managed via SKILL.md files in ~/.config/opencode/skill/
      // OpenCode automatically discovers and uses them via the skill tool

      const result = await window.electronAPI.session.chat({
        sessionId,
        message: messageWithContext,
        modelId: selectedModelId || 'claude-3-5-sonnet-20241022',
        providerId: selectedProviderId || 'anthropic'
      })

      // If server created a new session, navigate to it
      if (result?.newSessionId && result.newSessionId !== sessionId) {
        console.log('Session replaced with new ID:', result.newSessionId)
        navigate(`/workspace/${result.newSessionId}`, { replace: true })
      }
    } catch (error) {
      console.error('Failed to send message:', error)
      setIsRunning(false)
      updateSessionStatus(sessionId, 'error')
    } finally {
      // Reset sending flag
      sendingRef.current = false
    }
  }

  const handleAbort = async () => {
    if (sessionId) {
      await window.electronAPI.session.abort(sessionId)
      setIsRunning(false)
      updateSessionStatus(sessionId, 'idle')
    }
  }

  // Handle answer selection from question parts
  const handleSelectAnswer = async (partId: string, selectedOptions: string[]) => {
    if (!sessionId) return

    // Don't check isRunning or sendingRef here - questions can be answered while session is running
    console.log('[Workspace] handleSelectAnswer called:', partId, selectedOptions)

    // Find the question part to get requestId (for question tool)
    let requestId: string | undefined
    let questionIndex = 0

    messages.forEach((msg) => {
      msg.parts.forEach((part: any) => {
        if (part.id === partId) {
          // Question tool stores requestId in callID
          requestId = part.callID || part.state?.requestID || part.requestID || part.id
          // Get question index (usually 0 for first question)
          if (part.type === 'tool' && (part.tool?.toLowerCase() === 'question' || part.tool?.toLowerCase() === 'askuserquestion')) {
            const input = part.state?.input
            // Find which question index this is (default to 0)
            if (input?.questions && Array.isArray(input.questions)) {
              questionIndex = 0 // First question
            }
          }
          console.log('[Workspace] Found question part:', { requestId, questionIndex, callID: part.callID, part })
        }
      })
    })

    // Mark the question as answered in the messages
    setMessages((prev) => {
      return prev.map((msg) => ({
        ...msg,
        parts: msg.parts.map((part: any) => {
          if (part.id === partId) {
            // Mark tool-based question or native question as answered
            if (part.type === 'tool') {
              return {
                ...part,
                state: { ...part.state, status: 'completed', output: selectedOptions.join(', ') }
              }
            }
            return { ...part, answered: true, selectedOptions }
          }
          return part
        })
      }))
    })

    const answerText = selectedOptions.length === 1
      ? selectedOptions[0]
      : selectedOptions.join(', ')

    // Create user message showing the selection
    const userMessage: Message = {
      id: `answer-${Date.now()}`,
      role: 'user',
      parts: [{
        id: `answer-text-${Date.now()}`,
        type: 'text',
        text: answerText
      }],
      timestamp: new Date()
    }
    setMessages((prev) => [...prev, userMessage])

    // Save user message to database
    window.electronAPI.message.save({
      id: userMessage.id,
      session_id: sessionId,
      role: 'user',
      content: JSON.stringify(userMessage.parts)
    }).catch(console.error)

    setIsRunning(true)
    updateSessionStatus(sessionId, 'running')

    try {
      // Try using question.reply API first if we have requestId
      if (requestId) {
        // Build answers as array of arrays - SDK expects Array<Array<string>>
        // Each inner array is the answers for one question
        const answers: string[][] = [selectedOptions]
        console.log('[Workspace] Sending answer via question.reply API:', { requestId, answers })

        try {
          const result = await window.electronAPI.question.reply(requestId, answers)
          console.log('[Workspace] Question reply result:', result)

          if (result) {
            console.log('[Workspace] Question reply sent successfully')
            // Question API handles state internally, OpenCode will send events
            // Don't set isRunning to false here, wait for session.idle event
            return
          }
        } catch (replyError) {
          console.warn('[Workspace] question.reply failed, falling back to chat:', replyError)
        }
      }

      // Fallback to chat message if question.reply fails or no requestId
      console.log('[Workspace] Sending answer as chat message:', answerText)
      await window.electronAPI.session.chat({
        sessionId,
        message: answerText,
        modelId: selectedModelId || 'claude-3-5-sonnet-20241022',
        providerId: selectedProviderId || 'anthropic'
      })
    } catch (error) {
      console.error('[Workspace] Failed to send answer:', error)
      setIsRunning(false)
      updateSessionStatus(sessionId, 'error')
    }
  }

  // Helper: Check if tool is interactive (should not be grouped)
  // Uses the metadata-based check from toolGrouping
  const isInteractiveToolPart = (part: OpenCodePart): boolean => {
    if (part.type !== 'tool') return false
    return checkInteractiveTool(part as ToolGroupPart)
  }

  // Render parts with tool grouping - memoized for performance
  const renderMessageParts = useCallback((parts: OpenCodePart[]) => {
    // Separate tool parts from other parts
    const toolParts: ToolGroupPart[] = []
    const partsByIndex = new Map<number, OpenCodePart>()

    parts.forEach((part, index) => {
      partsByIndex.set(index, part)
      // Skip interactive tools from grouping - they need individual rendering
      // Also ensure part has required fields for ToolGroupPart
      if (part.type === 'tool' && !isInteractiveToolPart(part) && part.tool && part.state) {
        toolParts.push(part as ToolGroupPart)
      }
    })

    // Group tool parts (optimized grouping algorithm)
    const toolGroups = groupTools(toolParts)

    // Create a set of tool IDs that are in groups
    const groupedToolIds = new Set<string>()
    toolGroups.forEach(group => {
      group.tools.forEach(tool => groupedToolIds.add(tool.id))
    })

    // Render parts, replacing grouped tools with ToolGroupView
    const rendered: JSX.Element[] = []
    let processedToolGroups = new Set<string>()

    parts.forEach((part, index) => {
      if (part.type === 'tool') {
        // Interactive tools (question, askuserquestion) render individually
        if (isInteractiveToolPart(part)) {
          rendered.push(
            <PartRenderer
              key={part.id || `part-${index}`}
              part={part}
              onSelectAnswer={handleSelectAnswer}
            />
          )
          return
        }

        // Find which group this tool belongs to
        const toolGroup = toolGroups.find(g =>
          g.tools.some(t => t.id === part.id)
        )

        if (toolGroup && !processedToolGroups.has(toolGroup.id)) {
          // Render the group only once (on first tool encounter)
          rendered.push(
            <ToolGroupView key={toolGroup.id} group={toolGroup} />
          )
          processedToolGroups.add(toolGroup.id)
        }
        // Skip individual tool rendering (handled by group)
      } else {
        // Render non-tool parts normally
        rendered.push(
          <PartRenderer
            key={part.id || `part-${index}`}
            part={part}
            onSelectAnswer={handleSelectAnswer}
          />
        )
      }
    })

    return rendered
  }, [handleSelectAnswer])

  return (
    <div className="workspace">
      <div className="workspace-header">
        <div className="workspace-tabs">
          <button
            className={`tab ${activeTab === 'chat' ? 'active' : ''}`}
            onClick={() => setActiveTab('chat')}
          >
            <Icon name="chat" size={16} />
            <span>Chat</span>
          </button>
          <button
            className={`tab ${activeTab === 'files' ? 'active' : ''}`}
            onClick={() => setActiveTab('files')}
          >
            <Icon name="folder" size={16} />
            <span>Files</span>
          </button>
        </div>

        {/* Agent Status Bar */}
        <AgentStatusBar />

        {/* Plan mode indicator (detected from OpenCode) */}
        {isPlanMode && (
          <div className="plan-mode-indicator">
            <Icon name="architecture" size={14} />
            <span>Plan Mode</span>
          </div>
        )}

        {/* Workspace path indicator */}
        {currentSession?.project_path && (
          <div className={`workspace-path-indicator ${isSwitchingWorkspace ? 'switching' : ''}`}>
            {isSwitchingWorkspace ? (
              <>
                <span className="spinner-small" />
                <span>Switching workspace...</span>
              </>
            ) : (
              <>
                <Icon name="folder_open" size={14} />
                <span className="workspace-path-text">{currentSession.project_path}</span>
              </>
            )}
          </div>
        )}
      </div>

      <div className="messages-container">
        {messages.length === 0 ? (
          <div className="empty-state">
            <Icon name="chat_bubble" size={48} />
            <p>Start a conversation...</p>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`message ${msg.role}`}>
              <div className="message-avatar">
                {msg.role === 'user' ? 'U' : 'A'}
              </div>
              <div className="message-body">
                <div className="message-content">
                  {renderMessageParts(msg.parts)}
                </div>
                <div className="message-time">{msg.timestamp.toLocaleTimeString()}</div>
              </div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Active tool calls */}
      {currentTools.length > 0 && (
        <div className="active-tools">
          {currentTools
            .filter((t) => t.state === 'running')
            .map((tool) => (
              <div key={tool.id} className="active-tool">
                <span className="spinner" />
                <span>{tool.name}</span>
              </div>
            ))}
        </div>
      )}

      {isRunning && (
        <div className="running-controls">
          <button className="control-btn" onClick={handleAbort}>
            <Icon name="pause" size={16} />
            <span>Pause</span>
          </button>
          <button className="control-btn danger" onClick={handleAbort}>
            <Icon name="stop" size={16} />
            <span>Stop</span>
          </button>
        </div>
      )}

      <div className="input-area">
        {/* Attached files display */}
        {attachedFiles.length > 0 && (
          <div className="attached-files">
            {attachedFiles.map((file, idx) => (
              <div key={idx} className="attached-file-chip">
                <Icon name="description" size={14} />
                <div className="file-info">
                  <span className="file-name">{file.name}</span>
                  <span className="file-size">{formatFileSize(file.size)}</span>
                </div>
                <button
                  className="remove-file-btn"
                  onClick={() => setAttachedFiles(prev => prev.filter((_, i) => i !== idx))}
                >
                  <Icon name="close" size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="input-row">
          <button
            className="attach-btn"
            onClick={handleAttachFile}
            disabled={isRunning}
            title="Attach file"
          >
            <Icon name="attach_file" size={20} />
          </button>
          <textarea
            className="chat-input"
            placeholder="Type a message..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSendMessage(input)
              }
            }}
            disabled={isRunning}
          />
          <button
            className="send-btn"
            onClick={() => handleSendMessage(input)}
            disabled={!input.trim() || isRunning}
          >
            <Icon name="send" size={20} />
          </button>
        </div>

        <div className="input-controls">
          {/* Model Selector */}
          <div className="model-selector-wrapper">
            <button
              className="model-btn"
              onClick={() => setShowModelSelector(!showModelSelector)}
            >
              <Icon name="smart_toy" size={16} />
              <span>{modelDisplayName}</span>
              <Icon name="expand_more" size={16} />
            </button>

            {showModelSelector && providers.length > 0 && (
              <div className="model-dropdown">
                {providers.map((provider) => (
                  <div key={provider.id} className="model-group">
                    <div className="model-group-header">{provider.name || provider.id}</div>
                    {provider.models?.map((model) => (
                      <button
                        key={model.id}
                        className={`model-option ${selectedProviderId === provider.id && selectedModelId === model.id ? 'selected' : ''}`}
                        onClick={() => handleSelectModel(provider.id, model.id)}
                      >
                        <span>{model.name || model.id}</span>
                        {selectedProviderId === provider.id && selectedModelId === model.id && (
                          <Icon name="check" size={14} />
                        )}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {showModelSelector && providers.length === 0 && (
              <div className="model-dropdown empty">
                <p>Service not connected or API Key not configured</p>
                <button
                  className="btn-primary small"
                  onClick={() => navigate('/settings')}
                >
                  Go to Settings
                </button>
              </div>
            )}
          </div>

          {/* Service Status Indicator */}
          {!serviceReady && (
            <div className="service-status-mini">
              <Icon name="cloud_off" size={14} />
              <span>Not connected</span>
            </div>
          )}
        </div>
      </div>

      {/* Click outside to close model selector */}
      {showModelSelector && (
        <div className="backdrop" onClick={() => setShowModelSelector(false)} />
      )}
    </div>
  )
}