import { createContext } from 'react'

export const AuthContext = createContext({ isLoaded: true, isSignedIn: false, user: null, signOut: async () => {} })
