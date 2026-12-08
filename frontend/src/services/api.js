import axios from 'axios'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
})
let tokenGetter = null
export function setTokenGetter(getToken) { tokenGetter = getToken }
api.interceptors.request.use(async (config) => {
  const token = await tokenGetter?.()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})
const ROOM_CONNECT_TIMEOUT_MS = 4000
const CHAT_TIMEOUT_MS = 120000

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

export async function claimRoom(roomCode) {
  const { data } = await api.post(`/rooms/${encodeURIComponent(roomCode)}/claim`)
  return data
}

export async function getMyRooms() {
  const { data } = await api.get('/rooms/mine')
  return data
}

export async function getRoom(roomCode) {
  const { data } = await api.get(`/rooms/${encodeURIComponent(roomCode)}`, { timeout: ROOM_CONNECT_TIMEOUT_MS })
  return data
}

export function getRoomEventsUrl(roomCode) {
  return `${API_BASE_URL.replace(/\/$/, '')}/rooms/${encodeURIComponent(roomCode)}/events`
}

// Keep these paths centralized so they can follow the backend contract when it is added.
export async function uploadDocument(roomCode, file) {
  const body = new FormData()
  body.append('file', file)
  const { data } = await api.post(`/rooms/${encodeURIComponent(roomCode)}/upload`, body, {
    params: { uploaded_by: localStorage.getItem('folio_display_name') || 'Guest' },
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export async function deleteDocument(roomCode, fileId) {
  const { data } = await api.delete(`/rooms/${encodeURIComponent(roomCode)}/documents/${encodeURIComponent(fileId)}`)
  return data
}

export async function askQuestion(roomCode, question) {
  const { data } = await api.post(`/rooms/${encodeURIComponent(roomCode)}/chat`, { question }, { timeout: CHAT_TIMEOUT_MS })
  return data
}
