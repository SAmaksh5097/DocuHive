const STORAGE_KEY = 'folio_local_rooms'

function readRooms() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') } catch { return {} }
}

export function getLocalRoom(roomCode) {
  return readRooms()[roomCode.toUpperCase()] || null
}

export function saveLocalRoom(room) {
  const code = String(room.room_code || room.roomCode || room.code || '').toUpperCase()
  if (!code) return
  const rooms = readRooms()
  rooms[code] = { ...(rooms[code] || {}), ...room, room_code: code, offline: true }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(rooms))
}

function makeRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const values = new Uint8Array(6)
  crypto.getRandomValues(values)
  return Array.from(values, (value) => alphabet[value % alphabet.length]).join('')
}

export function createLocalRoom({ action, value, displayName, email }) {
  const roomCode = action === 'join' ? value.toUpperCase() : makeRoomCode()
  const existing = getLocalRoom(roomCode)
  const room = existing || {
    room_code: roomCode,
    room_name: action === 'create' ? value : `Room ${roomCode}`,
    overview: 'A shared room for documents, questions, and collaborative study.',
    documents: [],
    users: [],
  }
  room.users = [...(room.users || []), { display_name: displayName, email }]
  saveLocalRoom(room)
  return roomCode
}
