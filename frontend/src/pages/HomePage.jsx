import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowDown } from 'lucide-react'
import { motion } from 'motion/react'
import Brand from '../components/Brand.jsx'
import CreateRoomCard from '../components/home/CreateRoomCard.jsx'
import JoinRoomCard from '../components/home/JoinRoomCard.jsx'
import SiteFooter from '../components/SiteFooter.jsx'
import ThemeToggle from '../components/ThemeToggle.jsx'
import { UserButton } from '@clerk/react'
import { clerkEnabled } from '../auth/config.js'
import { useAppAuth } from '../auth/useAppAuth.js'
import { getMyRooms } from '../services/api.js'

export default function HomePage({ theme, onToggleTheme }) {
  const navigate = useNavigate()
  const { isSignedIn } = useAppAuth()
  const [myRooms, setMyRooms] = useState([])
  useEffect(() => {
    if (!isSignedIn) return
    getMyRooms().then(setMyRooms).catch(() => setMyRooms([]))
  }, [isSignedIn])
  const continueWith = (action, value) => {
    const params = new URLSearchParams({ action, value })
    navigate(`/continue?${params.toString()}`)
  }
  return <div className="home-shell" id="top">
      <header className="topbar"><Brand /><div className="topbar-actions"><a className="top-link" href="#how-it-works">How it works <ArrowDown size={14} /></a>{clerkEnabled() && (isSignedIn ? <UserButton /> : <><a className="top-link" href="/sign-in">Sign in</a><a className="button button-primary account-link" href="/sign-up">Create account</a></>)}<ThemeToggle theme={theme} onToggle={onToggleTheme} /></div></header>
    <main>
      <section className="hero-section">
        <motion.div className="hero-copy" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .55 }}>
          <h1>A single place to analyze<br /> <span>all your documents & policies</span><span>.</span></h1>
          <p className="hero-description">A room for your people, your reading, and the questions that move you forward. Start fresh or jump right in.</p>
        </motion.div>
        <motion.div className="cards-wrap" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .55, delay: .12 }}>
          <CreateRoomCard onCreate={(value) => continueWith('create', value)} />
          <JoinRoomCard onJoin={(value) => continueWith('join', value)} />
          <p className="privacy-note"><span className="tiny-lock">✳</span> No account required. Add your details in the next step.</p>
        </motion.div>
      </section>
      {isSignedIn && myRooms.length > 0 && <section className="saved-rooms"><p className="eyebrow">YOUR ACCOUNT</p><h2>Saved rooms</h2><div className="saved-room-list">{myRooms.map((room) => <Link className="saved-room-card" to={`/room/${encodeURIComponent(room.room_code)}`} key={room.room_code}><strong>{room.room_name}</strong><span>Room code: {room.room_code}</span></Link>)}</div></section>}
      <section className="how-section" id="how-it-works"><div><h2>Everything you need.<br /><span>Nothing in the way.</span></h2></div><div className="how-steps"><div className="how-step"><span>01</span><div><h3>Make it a room</h3><p>Name your space and share its code with your people.</p></div></div><div className="how-step"><span>02</span><div><h3>Bring the reading</h3><p>Upload text-based PDFs so everyone works from the same source.</p></div></div><div className="how-step"><span>03</span><div><h3>Ask better questions</h3><p>Explore your material with answers grounded in your room’s documents.</p></div></div></div></section>
    </main>
    <SiteFooter />
  </div>
}
