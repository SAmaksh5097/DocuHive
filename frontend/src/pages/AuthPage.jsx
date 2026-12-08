import { Link, Navigate, useLocation } from 'react-router'
import { SignIn, SignUp } from '@clerk/react'
import Brand from '../components/Brand.jsx'
import SiteFooter from '../components/SiteFooter.jsx'
import { clerkEnabled } from '../auth/config.js'
import { useAppAuth } from '../auth/useAppAuth.js'

export default function AuthPage({ mode }) {
  const { isLoaded, isSignedIn } = useAppAuth()
  const location = useLocation()
  const redirectUrl = new URLSearchParams(location.search).get('redirect_url') || '/'
  if (!clerkEnabled()) return <main className="auth-shell"><Brand /><section className="auth-card"><h1>Sign-in setup needed</h1><p>Add your Clerk publishable key to <code>frontend/.env</code>, then restart the frontend.</p><Link to="/">Back to DocuHive</Link></section></main>
  if (!isLoaded) return <main className="auth-shell"><p>Loading sign-in…</p></main>
  if (isSignedIn) return <Navigate to={redirectUrl} replace />
  const Form = mode === 'sign-up' ? SignUp : SignIn
  const otherMode = mode === 'sign-up' ? 'sign-in' : 'sign-up'
  return <div className="auth-shell"><header className="topbar"><Link to="/"><Brand /></Link><Link className="top-link" to="/">Back to DocuHive</Link></header><main className="auth-main"><section className="auth-card"><p className="eyebrow">DOCUHIVE ACCOUNT</p><h1>{mode === 'sign-up' ? 'Create your account' : 'Welcome back'}</h1><p>Sign in to keep your rooms and documents available.</p><Form routing="hash" signUpUrl="/sign-up" signInUrl="/sign-in" fallbackRedirectUrl={redirectUrl} appearance={{ elements: { rootBox: 'clerk-root', cardBox: 'clerk-card', card: 'clerk-inner-card' } }} /><p className="auth-switch">{mode === 'sign-up' ? 'Already have an account?' : 'New to DocuHive?'} <Link to={`/${otherMode}`}>{mode === 'sign-up' ? 'Sign in' : 'Create an account'}</Link></p></section></main><SiteFooter /></div>
}
