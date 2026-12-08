import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { ArrowLeft, ArrowRight, AtSign, LoaderCircle, UserRound } from 'lucide-react'
import { motion } from 'motion/react'
import Brand from '../components/Brand.jsx'
import SiteFooter from '../components/SiteFooter.jsx'
import ThemeToggle from '../components/ThemeToggle.jsx'
import { createRoom, getErrorMessage, joinRoom } from '../services/api.js'
import { createLocalRoom, saveLocalRoom } from '../services/localRooms.js'
import { useAppAuth } from '../auth/useAppAuth.js'

export default function IdentityPage({ theme, onToggleTheme }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { isSignedIn, user } = useAppAuth()
  const action = params.get('action')
  const value = params.get('value') || ''
  const [name, setName] = useState(localStorage.getItem('folio_display_name') || '')
  const [email, setEmail] = useState(localStorage.getItem('folio_email') || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const validAction = action === 'create' || action === 'join'
  const validValue = action === 'create' ? value.trim().length > 0 : /^[A-Z0-9]{6}$/.test(value.toUpperCase())

  useEffect(() => {
    if (!isSignedIn || !user) return
    const primaryEmail = user.primaryEmailAddress?.emailAddress || user.emailAddresses?.[0]?.emailAddress || ''
    const fullName = user.fullName || [user.firstName, user.lastName].filter(Boolean).join(' ')
    const timer = setTimeout(() => {
      if (fullName) setName(fullName.slice(0, 40))
      if (primaryEmail) setEmail(primaryEmail)
    }, 0)
    return () => clearTimeout(timer)
  }, [isSignedIn, user])

  if (!validAction || !validValue) return <Navigate to="/" replace />

  const handleSubmit = async (event) => {
    event.preventDefault()
    const displayName = name.trim()
    const normalizedEmail = email.trim()
    if (!displayName || !normalizedEmail) return
    setError('')
    setBusy(true)
    localStorage.setItem('folio_display_name', displayName)
    localStorage.setItem('folio_email', normalizedEmail)
    try {
      const result = action === 'create'
        ? await createRoom(value.trim(), displayName, normalizedEmail)
        : await joinRoom(value.toUpperCase(), displayName, normalizedEmail)
      const roomCode = result.room_code || result.roomCode || result.code || (action === 'join' ? value.toUpperCase() : null)
      if (!roomCode) throw new Error('The server response did not include a room code.')
      saveLocalRoom({ ...result, room_code: roomCode, room_name: result.room_name || result.name || (action === 'create' ? value.trim() : `Room ${roomCode}`), users: result.users || [{ display_name: displayName, email: normalizedEmail }], documents: result.documents || result.files || [] })
      navigate(`/room/${encodeURIComponent(roomCode)}`)
    } catch (requestError) {
      if (requestError.response && requestError.response.status < 500) {
        setError(getErrorMessage(requestError))
        return
      }
      try {
        const roomCode = createLocalRoom({ action, value: action === 'join' ? value.toUpperCase() : value.trim(), displayName, email: normalizedEmail })
        navigate(`/room/${encodeURIComponent(roomCode)}?offline=1`)
      } catch (fallbackError) {
        setError(fallbackError.message || getErrorMessage(requestError))
      }
    } finally {
      setBusy(false)
    }
  }

  return <div className="identity-shell" id="top">
    <header className="topbar"><Brand /><span className="topbar-note"><span className="online-dot" /> One quick step to your room</span><ThemeToggle theme={theme} onToggle={onToggleTheme} /></header>
    <main className="identity-main">
      <motion.section className="identity-card" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .35 }}>
        <Link className="identity-back" to="/"><ArrowLeft size={15} /> Back</Link>
        <div className="identity-step">STEP 2 OF 2 <span /></div>
        <div className="identity-icon"><UserRound size={22} /></div>
        <p className="eyebrow">{action === 'create' ? 'STARTING A NEW SPACE' : 'JOINING YOUR GROUP'}</p>
        <h1>Let’s get you<br /><span>into the room.</span></h1>
        <p className="identity-copy">{isSignedIn ? 'Your new room will stay in your account.' : <>No account needed—guest rooms last 3 hours. <Link to={`/sign-in?redirect_url=${encodeURIComponent(window.location.pathname + window.location.search)}`}>Sign in</Link> to create a room that stays in your account.</>}</p>
        <div className="selected-room"><span>{action === 'create' ? 'ROOM NAME' : 'ROOM CODE'}</span><strong>{value}</strong></div>
        <form onSubmit={handleSubmit} className="identity-form">
          <label htmlFor="display-name">Your name</label>
          <div className="identity-input-wrap"><UserRound size={16} /><input id="display-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Alex Morgan" maxLength={40} autoComplete="name" required /></div>
          <label htmlFor="email-address">Email address</label>
          <div className="identity-input-wrap"><AtSign size={16} /><input id="email-address" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required /></div>
          {error && <div className="identity-error" role="alert">{error}</div>}
          <button className="button button-primary identity-submit" type="submit" disabled={busy || !name.trim() || !email.trim()}>{busy ? <><LoaderCircle className="spin" size={17} /> Opening your room…</> : <>Continue to room <ArrowRight size={17} /></>}</button>
        </form>
        <p className="identity-privacy">Your details are used to identify you in this room. No password or account is created.</p>
      </motion.section>
    </main>
    <SiteFooter />
  </div>
}
