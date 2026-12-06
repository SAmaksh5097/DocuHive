import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { LoaderCircle } from 'lucide-react'
import { motion } from 'motion/react'
import RoomSidebar from '../components/room/RoomSidebar.jsx'
import ChatPanel from '../components/room/ChatPanel.jsx'
import { askQuestion, getErrorMessage, getRoom, uploadDocument } from '../services/api.js'
import { getLocalRoom, saveLocalRoom } from '../services/localRooms.js'

export default function RoomPage() {
  const { roomCode = '' } = useParams()
  const navigate = useNavigate()
  const [room, setRoom] = useState(null)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(new URLSearchParams(window.location.search).get('offline') === '1')
  const [notice, setNotice] = useState('')
  const [uploading, setUploading] = useState(false)
  const [sending, setSending] = useState(false)
  const [messages, setMessages] = useState([])
  const displayName = localStorage.getItem('folio_display_name') || 'Guest'
  const loadRoom = useCallback(async () => {
    setLoading(true)
    try {
      const result = await getRoom(roomCode.toUpperCase())
      setRoom(result)
      setOffline(false)
    }
    catch {
      const local = getLocalRoom(roomCode) || {
        room_code: roomCode.toUpperCase(), room_name: `Room ${roomCode.toUpperCase()}`,
        overview: 'This room is open in local preview mode. Connect the backend to load shared room data.',
        users: [{ display_name: displayName }], documents: [],
      }
      setRoom(local)
      setOffline(true)
    }
    finally { setLoading(false) }
  }, [displayName, roomCode])
  useEffect(() => { loadRoom() }, [loadRoom])
  const handleUpload = async (file) => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) { setNotice('Please choose a PDF file.'); return }
    setUploading(true); setNotice('')
    try {
      const result = await uploadDocument(roomCode, file)
      setNotice(result.message || `${file.name} added to this room.`)
      await loadRoom()
    }
    catch {
      const updated = { ...room, documents: [...(room.documents || room.files || []), { id: `${Date.now()}`, filename: file.name, size: file.size, local_only: true }] }
      setRoom(updated)
      saveLocalRoom(updated)
      setNotice(`${file.name} is listed in this browser preview. It needs the backend to be indexed for chat.`)
    }
    finally { setUploading(false) }
  }
  const handleAsk = async (question) => {
    const userMessage = { role: 'user', content: question, id: `${Date.now()}-user` }
    setMessages((current) => [...current, userMessage]); setSending(true); setNotice('')
    try {
      const result = await askQuestion(roomCode, question)
      const answer = result.answer || result.response || result.message || 'I couldn’t find an answer in the documents available in this room.'
      setMessages((current) => [...current, { role: 'assistant', content: answer, sources: result.sources || result.citations || [], id: `${Date.now()}-assistant` }])
    } catch (requestError) {
      setMessages((current) => [...current, { role: 'assistant', content: `I couldn’t reach the room assistant. ${getErrorMessage(requestError)}`, id: `${Date.now()}-assistant` }])
    } finally { setSending(false) }
  }
  if (loading) return <div className="room-loading"><LoaderCircle size={25} className="spin" /><p>Opening your room…</p></div>
  const roomData = room || {}
  return <motion.div className="room-layout" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .3 }}>
    <RoomSidebar room={roomData} roomCode={roomCode.toUpperCase()} displayName={displayName} onUpload={handleUpload} uploading={uploading} />
    <main className="room-main"><ChatPanel roomName={roomData.room_name || roomData.name || 'this room'} messages={messages} onAsk={handleAsk} sending={sending} hasSources={(roomData.documents || roomData.files || []).length > 0} offline={offline} />{notice && <div className="toast-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}</main>
  </motion.div>
}
