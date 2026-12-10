import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { LoaderCircle } from 'lucide-react'
import { motion } from 'motion/react'
import RoomSidebar from '../components/room/RoomSidebar.jsx'
import ChatPanel from '../components/room/ChatPanel.jsx'
import SiteFooter from '../components/SiteFooter.jsx'
import { askQuestion, claimRoom, deleteDocument, getErrorMessage, getRoom, getRoomEventsUrl, uploadDocument } from '../services/api.js'
import { getLocalRoom, removeLocalRoom, saveLocalRoom } from '../services/localRooms.js'
import { useAppAuth } from '../auth/useAppAuth.js'

const LONG_LOAD_MESSAGES = [
  'Hang on… we’re still on the free-tier backend 😅',
  'Waking up the backend… it takes a little nap sometimes ☕',
  'Almost there… the free tier is stretching its legs 🐢',
]

export default function RoomPage({ theme, onToggleTheme }) {
  const { roomCode = '' } = useParams()
  const navigate = useNavigate()
  const { isSignedIn } = useAppAuth()
  const [room, setRoom] = useState(null)
  const [loading, setLoading] = useState(true)
  const [longLoadMessage, setLongLoadMessage] = useState(-1)
  const [expired, setExpired] = useState(false)
  const [offline, setOffline] = useState(new URLSearchParams(window.location.search).get('offline') === '1')
  const [backendConnecting, setBackendConnecting] = useState(true)
  const [notice, setNotice] = useState('')
  const [uploading, setUploading] = useState(false)
  const [deletingDocumentId, setDeletingDocumentId] = useState(null)
  const [sending, setSending] = useState(false)
  const [messages, setMessages] = useState([])
  const [roomMenuOpen, setRoomMenuOpen] = useState(false)
  const displayName = localStorage.getItem('folio_display_name') || 'Guest'
  useEffect(() => {
    if (!loading) {
      setLongLoadMessage(-1)
      return undefined
    }
    let rotateTimer
    const revealTimer = setTimeout(() => {
      setLongLoadMessage(0)
      rotateTimer = setInterval(() => {
        setLongLoadMessage((current) => (current + 1) % LONG_LOAD_MESSAGES.length)
      }, 3000)
    }, 10000)
    return () => {
      clearTimeout(revealTimer)
      clearInterval(rotateTimer)
    }
  }, [loading])
  const loadRoom = useCallback(async ({ showLoading = true } = {}) => {
    if (showLoading) setLoading(true)
    const cachedRoom = getLocalRoom(roomCode)
    if (offline) {
      if (cachedRoom) setRoom(cachedRoom)
      else { setRoom(null); setExpired(true) }
      if (showLoading) setLoading(false)
      return
    }
    try {
      const result = await getRoom(roomCode.toUpperCase())
      setRoom(result)
      setOffline(false)
      setBackendConnecting(false)
    }
    catch (requestError) {
      if ([404, 410].includes(requestError.response?.status)) {
        removeLocalRoom(roomCode)
        setRoom(null)
        setOffline(false)
        setExpired(true)
        return
      }
      const local = getLocalRoom(roomCode) || {
        room_code: roomCode.toUpperCase(), room_name: `Room ${roomCode.toUpperCase()}`,
        created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
        access_mode: 'anonymous', owner_id: null,
        overview: 'This room is open in local preview mode. Connect the backend to load shared room data.',
        users: [{ display_name: displayName }], documents: [],
      }
      saveLocalRoom(local)
      setRoom(local)
      setOffline(true)
      setBackendConnecting(true)
    }
    finally { if (showLoading) setLoading(false) }
  }, [displayName, offline, roomCode])
  useEffect(() => { loadRoom() }, [loadRoom])
  useEffect(() => {
    if (!offline || expired) return undefined
    let active = true
    let timer
    const reconnect = async () => {
      try {
        const result = await getRoom(roomCode.toUpperCase())
        if (!active) return
        setRoom(result)
        setOffline(false)
        setBackendConnecting(false)
      } catch (requestError) {
        if (!active) return
        if ([404, 410].includes(requestError.response?.status)) return
        setBackendConnecting(true)
      } finally {
        if (active) timer = setTimeout(reconnect, 2000)
      }
    }
    reconnect()
    return () => { active = false; clearTimeout(timer) }
  }, [expired, offline, roomCode])
  useEffect(() => {
    if (!room?.expires_at) return undefined
    const remaining = Date.parse(room.expires_at) - Date.now()
    if (remaining <= 0) {
      removeLocalRoom(roomCode)
      setRoom(null)
      setExpired(true)
      return undefined
    }
    const timer = setTimeout(() => {
      removeLocalRoom(roomCode)
      setRoom(null)
      setExpired(true)
    }, remaining)
    return () => clearTimeout(timer)
  }, [room?.expires_at, roomCode])
  useEffect(() => {
    if (offline || expired || typeof EventSource === 'undefined') return undefined
    const events = new EventSource(getRoomEventsUrl(roomCode.toUpperCase()))
    events.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data)
        if (message.type === 'room_expired') {
          removeLocalRoom(roomCode)
          setRoom(null)
          setExpired(true)
          events.close()
        } else if (message.type !== 'connected') loadRoom({ showLoading: false })
      } catch { /* Ignore malformed event payloads and keep the stream alive. */ }
    }
    events.onerror = () => events.close()
    return () => events.close()
  }, [expired, loadRoom, offline, roomCode])
  const handleUpload = async (file) => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) { setNotice('Please choose a PDF file.'); return }
    setUploading(true); setNotice('')
    try {
      const result = await uploadDocument(roomCode, file)
      setNotice(result.message || `${file.name} added to this room.`)
      await loadRoom({ showLoading: false })
    }
    catch (requestError) {
      if ([404, 410].includes(requestError.response?.status)) {
        removeLocalRoom(roomCode)
        setRoom(null)
        setExpired(true)
        return
      }
      const updated = { ...room, documents: [...(room.documents || room.files || []), { id: `${Date.now()}`, filename: file.name, size: file.size, local_only: true }] }
      setRoom(updated)
      saveLocalRoom(updated)
      setNotice(`${file.name} is listed in this browser preview. It needs the backend to be indexed for chat.`)
    }
    finally { setUploading(false) }
  }
  const handleDeleteDocument = async (file) => {
    const fileId = file.id
    const fileName = file.file_name || file.filename || file.name || 'Document.pdf'
    setDeletingDocumentId(fileId)
    setNotice('')
    try {
      if (!offline) await deleteDocument(roomCode, fileId)
      setRoom((current) => {
        if (!current) return current
        const documents = (current.documents || current.files || []).filter((item) => item.id !== fileId)
        const updated = { ...current, documents }
        if (offline) saveLocalRoom(updated)
        return updated
      })
      setNotice(`${fileName} was deleted from this room.`)
    } catch (requestError) {
      setNotice(`Could not delete ${fileName}. ${getErrorMessage(requestError)}`)
    } finally { setDeletingDocumentId(null) }
  }
  const handleAsk = async (question) => {
    const userMessage = { role: 'user', content: question, id: `${Date.now()}-user` }
    setMessages((current) => [...current, userMessage]); setSending(true); setNotice('')
    try {
      const result = await askQuestion(roomCode, question)
      const answer = result.answer || result.response || result.message || 'I couldn’t find an answer in the documents available in this room.'
      setMessages((current) => [...current, { role: 'assistant', content: answer, sources: result.sources || result.citations || [], id: `${Date.now()}-assistant` }])
    } catch (requestError) {
      if ([404, 410].includes(requestError.response?.status)) {
        removeLocalRoom(roomCode)
        setRoom(null)
        setExpired(true)
        return
      }
      setMessages((current) => [...current, { role: 'assistant', content: `I couldn’t reach the room assistant. ${getErrorMessage(requestError)}`, id: `${Date.now()}-assistant` }])
    } finally { setSending(false) }
  }
  const handleClaim = async () => {
    try {
      const claimed = await claimRoom(roomCode.toUpperCase())
      setRoom(claimed)
      setNotice('This room is now saved to your account.')
    } catch (requestError) {
      setNotice(`Could not save this room. ${getErrorMessage(requestError)}`)
    }
  }
  if (expired) return <div className="room-page" id="top"><div className="room-error"><div className="error-mark"><LoaderCircle size={23} /></div><p className="eyebrow">ROOM EXPIRED</p><h1>This room’s 3-hour session has ended.</h1><p>Its documents and room data have been removed. Create a new room to continue.</p><button className="button button-dark" onClick={() => navigate('/')}>Back to home</button></div><SiteFooter /></div>
  if (loading) return <div className="room-page" id="top"><div className="room-loading"><LoaderCircle size={25} className="spin" /><p aria-live="polite">{longLoadMessage < 0 ? 'Opening your room…' : LONG_LOAD_MESSAGES[longLoadMessage]}</p></div><SiteFooter /></div>
  const roomData = room || {}
  return <div className="room-page" id="top">
    <motion.div className="room-layout" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .3 }}>
      <RoomSidebar room={roomData} roomCode={roomCode.toUpperCase()} displayName={displayName} onUpload={handleUpload} onDeleteDocument={handleDeleteDocument} deletingDocumentId={deletingDocumentId} uploading={uploading} isSignedIn={isSignedIn} onClaim={handleClaim} menuOpen={roomMenuOpen} setMenuOpen={setRoomMenuOpen} />
      <main className="room-main"><ChatPanel messages={messages} onAsk={handleAsk} onUpload={handleUpload} uploading={uploading} sending={sending} hasSources={(roomData.documents || roomData.files || []).length > 0} offline={offline} backendConnecting={backendConnecting} theme={theme} onToggleTheme={onToggleTheme} onOpenRoomMenu={() => setRoomMenuOpen(true)} />{notice && <div className="toast-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}</main>
    </motion.div>
    <SiteFooter />
  </div>
}
