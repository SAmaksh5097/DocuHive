import { useNavigate } from 'react-router'
import { ArrowDown, ArrowUpRight, FileText, Sparkles, Users } from 'lucide-react'
import { motion } from 'motion/react'
import Brand from '../components/Brand.jsx'
import CreateRoomCard from '../components/home/CreateRoomCard.jsx'
import JoinRoomCard from '../components/home/JoinRoomCard.jsx'

export default function HomePage() {
  const navigate = useNavigate()
  const continueWith = (action, value) => {
    const params = new URLSearchParams({ action, value })
    navigate(`/continue?${params.toString()}`)
  }
  return <div className="home-shell" id="top">
    <header className="topbar"><Brand /><a className="top-link" href="#how-it-works">How it works <ArrowDown size={14} /></a></header>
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
      <section className="how-section" id="how-it-works"><div><h2>Everything you need.<br /><span>Nothing in the way.</span></h2></div><div className="how-steps"><div className="how-step"><span>01</span><div><h3>Make it a room</h3><p>Name your space and share its code with your people.</p></div></div><div className="how-step"><span>02</span><div><h3>Bring the reading</h3><p>Upload text-based PDFs so everyone works from the same source.</p></div></div><div className="how-step"><span>03</span><div><h3>Ask better questions</h3><p>Explore your material with answers grounded in your room’s documents.</p></div></div></div></section>
    </main>
    <footer className="site-footer">
      <a
        href="#top"
        onClick={(event) => {
          event.preventDefault()
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
      >
        Back to top <ArrowUpRight size={14} />
      </a>
      <p>
        WebApp made with ❤️ by{' '}
        <a
          href="https://samaksh-arzare.vercel.app"
          target="_blank"
          rel="noopener noreferrer"
        >
          SAmaksh
        </a>
      </p>
    </footer>
  </div>
}
