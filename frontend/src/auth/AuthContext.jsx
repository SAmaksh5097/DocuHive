import { useEffect } from 'react'
import { ClerkProvider, useAuth, useUser } from '@clerk/react'
import { setTokenGetter } from '../services/api.js'
import { AuthContext } from './context.js'
import { publishableKey } from './config.js'

function ClerkBridge({ children }) {
  const auth = useAuth()
  const { user } = useUser()
  useEffect(() => {
    setTokenGetter(auth.isSignedIn ? auth.getToken : null)
    return () => setTokenGetter(null)
  }, [auth.getToken, auth.isSignedIn])
  return <AuthContext.Provider value={{ ...auth, user }}>{children}</AuthContext.Provider>
}

export function AuthProvider({ children }) {
  if (!publishableKey) return <AuthContext.Provider value={{ isLoaded: true, isSignedIn: false, user: null, signOut: async () => {} }}>{children}</AuthContext.Provider>
  return <ClerkProvider publishableKey={publishableKey}><ClerkBridge>{children}</ClerkBridge></ClerkProvider>
}

