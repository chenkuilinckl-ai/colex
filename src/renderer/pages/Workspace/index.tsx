import React, { useEffect, useState, useRef } from 'react'
import { useParams, useLocation } from 'react-router-dom'
import { Pause, Square, Send } from 'lucide-react'
import { useSessionStore } from '../../stores/sessionStore'
import './Workspace.css'

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
}

export function Workspace() {
  const { sessionId } = useParams()
  const location = useLocation()
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [isRunning, setIsRunning] = useState(false)
  const [progress, setProgress] = useState(0)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const { currentSession, selectSession, updateSessionStatus } = useSessionStore()

  useEffect(() => {
    if (sessionId) {
      selectSession(sessionId)
    }
  }, [sessionId])

  // Handle initial message from Home page
  useEffect(() => {
    const state = location.state as { initialMessage?: string } | null
    if (state?.initialMessage && sessionId) {
      handleSendMessage(state.initialMessage)
      // Clear the state to prevent re-sending
      window.history.replaceState({}, document.title)
    }
  }, [location.state, sessionId])

  // Subscribe to events
  useEffect(() => {
    const unsubscribe = window.electronAPI.session.onEvent((event) => {
      console.log('Event received:', event)

      switch (event.type) {
        case 'message.part.updated':
          // Handle streaming message updates
          const part = (event as any).properties?.part
          if (part?.type === 'text') {
            setMessages((prev) => {
              const last = prev[prev.length - 1]
              if (last?.role === 'assistant') {
                return [...prev.slice(0, -1), { ...last, content: last.content + (part.text || '') }]
              }
              return [
                ...prev,
                {
                  id: part.id || Date.now().toString(),
                  role: 'assistant',
                  content: part.text || '',
                  timestamp: new Date()
                }
              ]
            })
          }
          break

        case 'session.idle':
          setIsRunning(false)
          setProgress(100)
          updateSessionStatus(sessionId!, 'completed')
          break

        case 'session.error':
          setIsRunning(false)
          updateSessionStatus(sessionId!, 'error')
          break
      }
    })

    return () => unsubscribe()
  }, [sessionId])

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSendMessage = async (text: string) => {
    if (!text.trim() || !sessionId) return

    // Add user message
    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: text,
      timestamp: new Date()
    }
    setMessages((prev) => [...prev, userMessage])
    setInput('')
    setIsRunning(true)
    setProgress(10)
    updateSessionStatus(sessionId, 'running')

    try {
      await window.electronAPI.session.chat({
        sessionId,
        message: text,
        modelId: 'claude-3-5-sonnet-20241022',
        providerId: 'anthropic'
      })
    } catch (error) {
      console.error('Failed to send message:', error)
      setIsRunning(false)
      updateSessionStatus(sessionId, 'error')
    }
  }

  const handleAbort = async () => {
    if (sessionId) {
      await window.electronAPI.session.abort(sessionId)
      setIsRunning(false)
      updateSessionStatus(sessionId, 'idle')
    }
  }

  return (
    <div className="workspace">
      <div className="workspace-tabs">
        <button className="tab active">💬 对话</button>
        <button className="tab">📄 预览</button>
        <button className="tab">📋 规划</button>
      </div>

      <div className="messages-container">
        {messages.length === 0 ? (
          <div className="empty-state">
            <p>Start a conversation...</p>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`message ${msg.role}`}>
              <div className="message-content">{msg.content}</div>
              <div className="message-time">
                {msg.timestamp.toLocaleTimeString()}
              </div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {isRunning && (
        <div className="progress-bar-container">
          <div className="progress-info">
            <span>正在执行...</span>
            <span>{progress}%</span>
          </div>
          <div className="progress-bar">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
          <div className="progress-controls">
            <button className="control-btn" onClick={handleAbort}>
              <Pause size={14} />
              <span>暂停</span>
            </button>
            <button className="control-btn danger" onClick={handleAbort}>
              <Square size={14} />
              <span>终止</span>
            </button>
          </div>
        </div>
      )}

      <div className="input-area">
        <textarea
          className="chat-input"
          placeholder="输入消息..."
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
          <Send size={18} />
        </button>
      </div>
    </div>
  )
}

export { Workspace }
