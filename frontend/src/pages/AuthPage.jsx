import { Link, Navigate, useLocation } from 'react-router'
import { SignIn, SignUp } from '@clerk/react'
import Brand from '../components/Brand.jsx'
import { clerkEnabled } from '../auth/config.js'
import { useAppAuth } from '../auth/useAppAuth.js'

export default function AuthPage({ mode }) {
  const { isLoaded, isSignedIn } = useAppAuth()
  const location = useLocation()
  const redirectUrl = new URLSearchParams(location.search).get('redirect_url') || '/'
  if (!clerkEnabled()) return <main className="auth-shell"><Brand /><section className="auth-card"><h1>Sign-in setup needed</h1><p>Add your Clerk publishable key to <code>frontend/.env</code>, then restart the frontend.</p><Link to="/">Back to DocuHive</Link></section></main>
  if (!isLoaded) return null
  if (isSignedIn) return <Navigate to={redirectUrl} replace />
  const Form = mode === 'sign-up' ? SignUp : SignIn
  return <main className="auth-page"><Form routing="hash" signUpUrl="/sign-up" signInUrl="/sign-in" fallbackRedirectUrl={redirectUrl} /></main>
}
