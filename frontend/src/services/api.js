import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000/api',
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
})
const ROOM_CONNECT_TIMEOUT_MS = 4000

export function getErrorMessage(error) {
  return error.response?.data?.detail || error.response?.data?.message || error.message || 'Something went wrong. Please try again.'
}

export async function createRoom(roomName, displayName, email) {
  const { data } = await api.post('/rooms', { room_name: roomName, display_name: displayName, email }, { timeout: ROOM_CONNECT_TIMEOUT_MS })
  return data
}

export async function joinRoom(roomCode, displayName, email) {
  const { data } = await api.post(`/rooms/${encodeURIComponent(roomCode)}/join`, { display_name: displayName, email }, { timeout: ROOM_CONNECT_TIMEOUT_MS })
  return data
}

export async function getRoom(roomCode) {
  const { data } = await api.get(`/rooms/${encodeURIComponent(roomCode)}`, { timeout: ROOM_CONNECT_TIMEOUT_MS })
  return data
}

// Keep these paths centralized so they can follow the backend contract when it is added.
export async function uploadDocument(roomCode, file) {
  const body = new FormData()
  body.append('file', file)
  const { data } = await api.post(`/rooms/${encodeURIComponent(roomCode)}/documents`, body, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export async function askQuestion(roomCode, question) {
  const { data } = await api.post(`/rooms/${encodeURIComponent(roomCode)}/chat`, { question })
  return data
}
