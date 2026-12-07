const STORAGE_KEY = 'folio_local_rooms'
const ROOM_TTL_MS = 3 * 60 * 60 * 1000

function readRooms() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') } catch { return {} }
}

export function getLocalRoom(roomCode) {
  const rooms = readRooms()
  const room = rooms[roomCode.toUpperCase()]
  if (!room) return null
  const expiry = Date.parse(room.expires_at || '') || (Date.parse(room.created_at || '') + ROOM_TTL_MS)
  if (!Number.isFinite(expiry) || expiry <= Date.now()) {
    delete rooms[roomCode.toUpperCase()]
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rooms))
    return null
  }
  return room
}

export function removeLocalRoom(roomCode) {
  const rooms = readRooms()
  delete rooms[roomCode.toUpperCase()]
  localStorage.setItem(STORAGE_KEY, JSON.stringify(rooms))
}

export function saveLocalRoom(room) {
  const code = String(room.room_code || room.roomCode || room.code || '').toUpperCase()
  if (!code) return
  const rooms = readRooms()
  const existing = rooms[code] || {}
  const createdAt = room.created_at || existing.created_at || new Date().toISOString()
  const expiresAt = room.expires_at || existing.expires_at || new Date(Date.parse(createdAt) + ROOM_TTL_MS).toISOString()
  rooms[code] = { ...existing, ...room, room_code: code, created_at: createdAt, expires_at: expiresAt, access_mode: 'anonymous', owner_id: null, offline: true }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(rooms))
}

function makeRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const values = new Uint8Array(6)
  crypto.getRandomValues(values)
  return Array.from(values, (value) => alphabet[value % alphabet.length]).join('')
}

export function createLocalRoom({ action, value, displayName, email }) {
  const rooms = readRooms()
  for (const [code, room] of Object.entries(rooms)) {
    const expiry = Date.parse(room.expires_at || '') || (Date.parse(room.created_at || '') + ROOM_TTL_MS)
    if (!Number.isFinite(expiry) || expiry <= Date.now()) delete rooms[code]
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(rooms))
  if (action === 'create' && Object.keys(rooms).length >= 10) {
    throw new Error('The 10-room preview capacity has been reached.')
  }
  const roomCode = action === 'join' ? value.toUpperCase() : makeRoomCode()
  const existing = rooms[roomCode]
  const room = existing || {
    room_code: roomCode,
    room_name: action === 'create' ? value : `Room ${roomCode}`,
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + ROOM_TTL_MS).toISOString(),
    access_mode: 'anonymous',
    owner_id: null,
    overview: 'A shared room for documents, questions, and collaborative study.',
    documents: [],
    users: [],
  }
  const users = room.users || []
  if (!users.some((user) => (user.email || '').toLowerCase() === email.toLowerCase())) {
    room.users = [...users, { display_name: displayName, email }]
  }
  saveLocalRoom(room)
  return roomCode
}
