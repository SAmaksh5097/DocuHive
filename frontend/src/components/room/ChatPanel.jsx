import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Bot, FileText, LoaderCircle, Menu, MessageCircle, Minus, Plus, Sparkles } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import ThemeToggle from '../ThemeToggle.jsx'

const MIN_FONT_SIZE = 12
const MAX_FONT_SIZE = 20
const FONT_SIZE_STEP = 2
const BACKEND_WAIT_MESSAGES = [
  'Hang on… we’re still on the free-tier backend 😅',
  'Waking up the backend… it takes a little nap sometimes ☕',
  'Almost there… the free tier is stretching its legs 🐢',
]

const suggestions = ['Give me a quick overview', 'What are the key ideas?', 'Help me understand a tricky part', 'What are the main takeaways?', 'Summarize this document', 'What is the author’s argument?', 'What are the implications of this?', 'What are the strengths and weaknesses?', 'What is the context of this document?', 'What are the key terms and concepts?']

function getRandomSuggestions() {
  const shuffled = [...suggestions]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1))
    const current = shuffled[index]
    shuffled[index] = shuffled[randomIndex]
    shuffled[randomIndex] = current
  }
  return shuffled.slice(0, 3)
}

export default function ChatPanel({ messages, onAsk, onUpload, onOpenRoomMenu, uploading = false, sending, hasSources, offline = false, backendConnecting = false, theme, onToggleTheme }) {
  const [question, setQuestion] = useState('')
  const [fontSize, setFontSize] = useState(MIN_FONT_SIZE)
  const [backendWaitMessage, setBackendWaitMessage] = useState(-1)
  const [backendTimedOut, setBackendTimedOut] = useState(false)
  const [draggingPdf, setDraggingPdf] = useState(false)
  const [visibleSuggestions] = useState(getRandomSuggestions)
  const endRef = useRef(null)
  const attachInputRef = useRef(null)
  useEffect(() => {
    if (!backendConnecting) {
      setBackendWaitMessage(-1)
      setBackendTimedOut(false)
      return undefined
    }
    let rotateTimer
    const timeoutTimer = setTimeout(() => {
      clearInterval(rotateTimer)
      setBackendTimedOut(true)
    }, 120000)
    const revealTimer = setTimeout(() => {
      setBackendWaitMessage(0)
      rotateTimer = setInterval(() => {
        setBackendWaitMessage((current) => (current + 1) % BACKEND_WAIT_MESSAGES.length)
      }, 3000)
    }, 10000)
    return () => {
      clearTimeout(revealTimer)
      clearTimeout(timeoutTimer)
      clearInterval(rotateTimer)
    }
  }, [backendConnecting])
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, sending])
  const submit = (value = question) => { const trimmed = value.trim(); if (!trimmed || sending) return; onAsk(trimmed); setQuestion('') }
  const hasDraggedFiles = (event) => Array.from(event.dataTransfer?.items || []).some((item) => item.kind === 'file') || Array.from(event.dataTransfer?.types || []).includes('Files')
  const handleDrop = (event) => {
    event.preventDefault()
    setDraggingPdf(false)
    const file = Array.from(event.dataTransfer.files || []).find((item) => item.type === 'application/pdf' || item.name.toLowerCase().endsWith('.pdf')) || event.dataTransfer.files?.[0]
    if (file && !uploading) onUpload(file)
  }
  return <section className="chat-panel" style={{ '--chat-font-size': `${fontSize}px` }}>
    <header className="chat-header"><button className="mobile-chat-menu-button" type="button" aria-label="Open room menu" onClick={onOpenRoomMenu}><Menu size={21} /></button><div className="chat-heading"><span className="bot-avatar"><Sparkles size={17} /></span><div><h2>Room assistant</h2><p aria-live="polite">{backendConnecting ? backendTimedOut ? 'Backend unavailable. Please try another room.' : <><LoaderCircle size={11} className="spin connection-spinner" /> {backendWaitMessage < 0 ? 'Connecting to backend' : BACKEND_WAIT_MESSAGES[backendWaitMessage]}</> : <><span className={offline ? 'offline-dot' : 'online-dot'} /> {offline ? 'Local preview · backend offline' : hasSources ? 'Grounded in this room’s sources' : 'Waiting for your first source'}</>}</p></div></div><div className="chat-header-actions"><div className="chat-text-size" role="group" aria-label={`Message text size, ${MIN_FONT_SIZE} to ${MAX_FONT_SIZE} pixels`}><button type="button" onClick={() => setFontSize((size) => Math.max(MIN_FONT_SIZE, size - FONT_SIZE_STEP))} disabled={fontSize === MIN_FONT_SIZE} aria-label="Decrease message text size"><Minus size={14} /></button><output aria-live="polite">{fontSize}px</output><button type="button" onClick={() => setFontSize((size) => Math.min(MAX_FONT_SIZE, size + FONT_SIZE_STEP))} disabled={fontSize === MAX_FONT_SIZE} aria-label="Increase message text size"><Plus size={14} /></button></div><ThemeToggle theme={theme} onToggle={onToggleTheme} /></div></header>
    <div className={`chat-scroll${draggingPdf ? ' chat-drop-active' : ''}`} onDragEnter={(event) => { if (hasDraggedFiles(event)) { event.preventDefault(); setDraggingPdf(true) } }} onDragOver={(event) => { if (hasDraggedFiles(event)) event.preventDefault() }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDraggingPdf(false) }} onDrop={handleDrop}>
      {draggingPdf && <div className="chat-drop-overlay" aria-hidden="true"><FileText size={25} /><strong>{uploading ? 'Adding PDF…' : 'Drop a PDF to add it to this room'}</strong></div>}
      {!messages.length ? <div className="welcome-state"><div className="welcome-orbit"><span className="orbit-dot orbit-one" /><span className="orbit-dot orbit-two" /><span className="welcome-icon"><Bot size={27} /></span></div><h2>What would you like<br />to figure out?</h2><p className="welcome-copy">Answers are based on the PDFs shared in this room.</p>
        <div className="suggestion-list">{visibleSuggestions.map((item) => <button key={item} onClick={() => submit(item)} disabled={!hasSources || sending}><span><MessageCircle size={15} /></span>{item}<ArrowUp size={14} className="suggestion-arrow" /></button>)}</div>
        {!hasSources && <p className="add-source-note"><FileText size={14} /> Add a PDF from the sidebar to get started.</p>}
      </div> : <div className="message-list">{messages.map((message, i) => <div className={`message-row ${message.role === 'user' ? 'message-user' : ''}`} key={message.id || i}><div className={message.role === 'user' ? 'user-avatar' : 'message-bot-icon'}>{message.role === 'user' ? 'Y' : <Sparkles size={15} />}</div><div className="message-body"><span className="message-label">{message.role === 'user' ? 'YOU' : 'ROOM ASSISTANT'}</span><div className="message-content">{message.role === 'assistant' ? <ReactMarkdown>{message.content}</ReactMarkdown> : message.content}</div>{message.sources?.length > 0 && <div className="citation-list">{message.sources.map((source, j) => <span key={j}><FileText size={12} />{source.filename || source.name || 'Room source'}{source.page ? ` · p. ${source.page}` : ''}</span>)}</div>}</div></div>)}{sending && <div className="message-row"><div className="message-bot-icon"><Sparkles size={15} /></div><div className="thinking"><LoaderCircle size={15} className="spin" /> Looking through your room’s sources…</div></div>}<div ref={endRef} /></div>}
    </div>
    <form className="composer-wrap" onSubmit={(event) => { event.preventDefault(); submit() }}><div className="composer"><input ref={attachInputRef} type="file" accept="application/pdf,.pdf" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) onUpload(file); event.target.value = '' }} /><button className="attach-pdf-button" type="button" aria-label="Add a PDF" title="Add a PDF" onClick={() => attachInputRef.current?.click()} disabled={uploading}><Plus size={20} /></button><textarea value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit() } }} placeholder={hasSources ? 'Ask something about your documents…' : 'Add a PDF before asking a question'} rows={1} disabled={!hasSources || sending} /><button className="send-button" type="submit" aria-label="Send question" disabled={!question.trim() || !hasSources || sending}><ArrowUp size={19} /></button></div><div className="composer-foot"><span><FileText size={12} /> Drag and drop a PDF anywhere in the chat to add it</span></div></form>
  </section>
}
