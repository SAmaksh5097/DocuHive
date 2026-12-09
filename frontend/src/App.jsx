import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import HomePage from './pages/HomePage.jsx'
import IdentityPage from './pages/IdentityPage.jsx'
import RoomPage from './pages/RoomPage.jsx'
import AuthPage from './pages/AuthPage.jsx'
import { AuthProvider } from './auth/AuthContext.jsx'
import { Analytics } from "@vercel/analytics/react"
export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('docuhive_theme') || 'light')
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const toggleTheme = (event) => {
    const nextTheme = theme === 'light' ? 'dark' : 'light'
    const applyTheme = () => {
      localStorage.setItem('docuhive_theme', nextTheme)
      document.documentElement.dataset.theme = nextTheme
      setTheme(nextTheme)
    }

    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const bounds = event.currentTarget.getBoundingClientRect()
      const x = event.detail === 0 ? bounds.left + bounds.width / 2 : event.clientX
      const y = event.detail === 0 ? bounds.top + bounds.height / 2 : event.clientY
      const viewportWidth = window.innerWidth
      const viewportHeight = window.innerHeight
      const radius = Math.max(
        Math.hypot(x, y),
        Math.hypot(viewportWidth - x, y),
        Math.hypot(x, viewportHeight - y),
        Math.hypot(viewportWidth - x, viewportHeight - y),
      )
      const amplitude = Math.max(viewportWidth, viewportHeight) * 0.04
      const margin = Math.max(viewportWidth, viewportHeight) * 0.12
      const phase = Math.random() * Math.PI * 2
      const pointCount = 48
      const wavePoints = Array.from({ length: pointCount }, (_, index) => {
        const angle = (index / pointCount) * Math.PI * 2
        const variation = Math.sin(angle * 5 + phase) * amplitude
          + Math.sin(angle * 9 - phase) * amplitude * 0.25
        const distance = radius + margin + variation
        return `${x + Math.cos(angle) * distance}px ${y + Math.sin(angle) * distance}px`
      })
      const collapsedWave = Array(pointCount).fill(`${x}px ${y}px`).join(', ')

      document.documentElement.style.setProperty('--theme-wave-start', collapsedWave)
      document.documentElement.style.setProperty('--theme-wave-end', wavePoints.join(', '))

      document.startViewTransition(() => flushSync(applyTheme))
      return
    }

    applyTheme()
  }

  return (
    <AuthProvider><BrowserRouter>
      <Analytics/>
      <Routes>
        <Route path="/" element={<HomePage theme={theme} onToggleTheme={toggleTheme} />} />
        <Route path="/continue" element={<IdentityPage theme={theme} onToggleTheme={toggleTheme} />} />
        <Route path="/room/:roomCode" element={<RoomPage theme={theme} onToggleTheme={toggleTheme} />} />
        <Route path="/sign-in/*" element={<AuthPage mode="sign-in" />} />
        <Route path="/sign-up/*" element={<AuthPage mode="sign-up" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter></AuthProvider>
  )
}
