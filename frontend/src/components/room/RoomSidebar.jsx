import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, Copy, FileText, FolderOpen, LayoutDashboard, Plus, Sparkles, Trash2, Users, X } from 'lucide-react'
import Brand from '../Brand.jsx'
import { clerkEnabled } from '../../auth/config.js'

export default function RoomSidebar({ room, roomCode, displayName, onUpload, onDeleteDocument, deletingDocumentId, uploading, isSignedIn, onClaim, menuOpen, setMenuOpen }) {
  const inputRef = useRef(null)
  const [copied, setCopied] = useState(false)
  const [clock, setClock] = useState(0)
  useEffect(() => {
    const initial = setTimeout(() => setClock(Date.now()), 0)
    const timer = setInterval(() => setClock(Date.now()), 30_000)
    return () => { clearTimeout(initial); clearInterval(timer) }
  }, [])
  useEffect(() => {
    if (!menuOpen) return undefined
    const closeOnEscape = (event) => { if (event.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen, setMenuOpen])
  const files = room.documents || room.files || []
  const expiresAt = room.expires_at ? Date.parse(room.expires_at) : NaN
  const remainingMs = Number.isFinite(expiresAt) ? Math.max(0, expiresAt - clock) : null
  const remainingMinutes = remainingMs === null ? null : Math.ceil(remainingMs / 60_000)
  const roomPeople = room.users || room.members || room.participants || []
  const people = Array.isArray(roomPeople) && roomPeople.length ? roomPeople : [{ display_name: displayName || 'Guest' }]
  const copyCode = async () => {
    try { await navigator.clipboard.writeText(roomCode); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch { setCopied(false) }
  }
  const roomName = room.room_name || room.name || 'Study room'
  return <aside className={`room-sidebar${menuOpen ? ' room-sidebar-open' : ''}`}>
    {menuOpen && <button type="button" className="room-drawer-backdrop" aria-label="Close room menu" onClick={() => setMenuOpen(false)} />}
    <div className={`room-sidebar-drawer${menuOpen ? ' is-open' : ''}`}>
    <button className="room-drawer-close" type="button" aria-label="Close room menu" onClick={() => setMenuOpen(false)}><X size={20} /></button>
    <div className="sidebar-brand-row"><Brand /><a href="/" className="icon-button" aria-label="Back home"><ArrowLeft size={18} /></a></div>
    <div className="sidebar-room"><p className="eyebrow">YOUR ROOM</p><h1>{roomName}</h1><div className="room-code-box"><div><span>ROOM CODE</span><strong>{roomCode}</strong></div><button onClick={copyCode} aria-label="Copy room code">{copied ? <Check size={15} /> : <Copy size={15} />}</button></div><p className="share-hint">Share this code with your group to bring them in.</p>{remainingMinutes !== null && <p className="room-validity" aria-live="polite"><span>ROOM VALIDITY</span><strong>{remainingMinutes > 0 ? `${Math.floor(remainingMinutes / 60)}h ${remainingMinutes % 60}m remaining` : 'Expired'}</strong><small>Room and its data are deleted after 3 hours.</small></p>}{room.access_mode === 'anonymous' && !room.offline && (isSignedIn ? <button className="button button-primary claim-room" onClick={onClaim}>Save room to my account</button> : clerkEnabled() && <a className="button button-primary claim-room" href={`/sign-in?redirect_url=${encodeURIComponent(`/room/${roomCode}`)}`}>Sign in to save this room</a>)}</div>
    <div className="upload-spotlight">
      <input ref={inputRef} type="file" accept="application/pdf,.pdf" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) onUpload(file); event.target.value = '' }} />
      <button className="upload-button upload-spotlight-button" onClick={() => inputRef.current?.click()} disabled={uploading} aria-label={uploading ? 'Adding PDF' : 'Add a PDF to this room'}><span className="upload-plus"><Plus size={17} /></span><span>{uploading ? 'Adding PDF…' : 'Add a PDF'}<small>Choose a document to share</small></span></button>
    </div>
    <div className="sidebar-content">
    <section className="sidebar-overview"><div className="section-title"><span><LayoutDashboard size={15} /> OVERVIEW</span></div><p>{room.overview || 'A shared space for your group to study from the same documents.'}</p><div className="overview-stats"><span><Users size={13} /> {people.length} {people.length === 1 ? 'person' : 'people'}</span><span><FileText size={13} /> {files.length} {files.length === 1 ? 'document' : 'documents'}</span></div></section>
    <section className="people-panel"><div className="section-title"><span><Users size={15} /> PEOPLE</span><span className="count-badge">{people.length}</span></div><div className="people-list">{people.map((person, index) => { const personName = typeof person === 'string' ? person : person.display_name || person.name || (person.email === localStorage.getItem('folio_email') ? displayName : 'Room member'); return <div className="person-row" key={person.id || person.email || `${personName}-${index}`}><span className="person-avatar">{personName[0]?.toUpperCase() || 'U'}</span><span>{personName}<small>{personName === displayName ? 'You' : 'In this room'}</small></span><i /></div> })}</div></section>
    <div className="sidebar-section"><div className="section-title"><span><FolderOpen size={15} /> DOCUMENTS</span><span className="count-badge">{files.length}</span></div>
      {files.length ? <div className="file-list">{files.map((file, i) => { const fileId = file.id; const fileName = file.filename || file.file_name || file.name || 'Document.pdf'; return <div className="file-row" key={fileId || fileName || i}><span className="pdf-icon"><FileText size={16} /></span><span className="file-name">{fileName}<small>{file.status || (file.page_count ? `${file.page_count} pages` : 'PDF document')}</small></span><button className="delete-file-button" type="button" aria-label={`Delete ${fileName}`} title="Delete document" disabled={!fileId || deletingDocumentId === fileId || file.status === 'deleting'} onClick={() => { if (window.confirm(`Delete “${fileName}” and its indexed document data from this room?`)) onDeleteDocument(file) }}><Trash2 size={14} /></button></div> })}</div> : <div className="empty-sources">Your shared reading<br />will show up here.</div>}
    </div></div>
    <div className="sidebar-bottom"><div className="sidebar-tip"><Sparkles size={14} /><span>Answers draw from documents added to this room.</span></div></div>
    </div>
  </aside>
}
