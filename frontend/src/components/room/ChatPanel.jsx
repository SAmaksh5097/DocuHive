import { useEffect, useRef, useState } from 'react'
import { ArrowUp, BookOpen, Bot, FileText, LoaderCircle, MessageCircle, Sparkles } from 'lucide-react'
import ReactMarkdown from 'react-markdown'

const suggestions = ['Give me a quick overview', 'What are the key ideas?', 'Help me understand a tricky part']

export default function ChatPanel({ roomName, messages, onAsk, sending, hasSources, offline = false }) {
  const [question, setQuestion] = useState('')
  const endRef = useRef(null)
  useEffect(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), [messages, sending])
  const submit = (value = question) => { const trimmed = value.trim(); if (!trimmed || sending) return; onAsk(trimmed); setQuestion('') }
  return <section className="chat-panel">
    <header className="chat-header"><div className="chat-heading"><span className="bot-avatar"><Sparkles size={17} /></span><div><h2>Room assistant</h2><p><span className={offline ? 'offline-dot' : 'online-dot'} /> {offline ? 'Local preview · backend offline' : hasSources ? 'Grounded in this room’s sources' : 'Waiting for your first source'}</p></div></div><span className="source-mode"><BookOpen size={14} /> ROOM SOURCES</span></header>
    <div className="chat-scroll">
      {!messages.length ? <div className="welcome-state"><div className="welcome-orbit"><span className="orbit-dot orbit-one" /><span className="orbit-dot orbit-two" /><span className="welcome-icon"><Bot size={27} /></span></div><p className="eyebrow">A FRESH PAGE</p><h2>What would you like<br />to figure out?</h2><p className="welcome-copy">Ask a question about <strong>{roomName}</strong>. Answers are based on the PDFs shared in this room.</p>
        <div className="suggestion-list">{suggestions.map((item) => <button key={item} onClick={() => submit(item)} disabled={!hasSources || sending}><span><MessageCircle size={15} /></span>{item}<ArrowUp size={14} className="suggestion-arrow" /></button>)}</div>
        {!hasSources && <p className="add-source-note"><FileText size={14} /> Add a PDF from the sidebar to get started.</p>}
      </div> : <div className="message-list">{messages.map((message, i) => <div className={`message-row ${message.role === 'user' ? 'message-user' : ''}`} key={message.id || i}><div className={message.role === 'user' ? 'user-avatar' : 'message-bot-icon'}>{message.role === 'user' ? 'Y' : <Sparkles size={15} />}</div><div className="message-body"><span className="message-label">{message.role === 'user' ? 'YOU' : 'ROOM ASSISTANT'}</span><div className="message-content">{message.role === 'assistant' ? <ReactMarkdown>{message.content}</ReactMarkdown> : message.content}</div>{message.sources?.length > 0 && <div className="citation-list">{message.sources.map((source, j) => <span key={j}><FileText size={12} />{source.filename || source.name || 'Room source'}{source.page ? ` · p. ${source.page}` : ''}</span>)}</div>}</div></div>)}{sending && <div className="message-row"><div className="message-bot-icon"><Sparkles size={15} /></div><div className="thinking"><LoaderCircle size={15} className="spin" /> Looking through your room’s sources…</div></div>}<div ref={endRef} /></div>}
    </div>
    <form className="composer-wrap" onSubmit={(event) => { event.preventDefault(); submit() }}><div className="composer"><textarea value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit() } }} placeholder={hasSources ? 'Ask something about your documents…' : 'Add a PDF before asking a question'} rows={1} disabled={!hasSources || sending} /><button className="send-button" type="submit" aria-label="Send question" disabled={!question.trim() || !hasSources || sending}><ArrowUp size={19} /></button></div><div className="composer-foot"><span><span className="safe-dot" /> Answers stay grounded in this room’s documents</span><span>ENTER TO SEND <kbd>↵</kbd></span></div></form>
  </section>
}
