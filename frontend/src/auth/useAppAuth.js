import { useContext } from 'react'
import { AuthContext } from './context.js'

export function useAppAuth() { return useContext(AuthContext) }
