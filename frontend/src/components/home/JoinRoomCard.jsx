import { useState } from 'react'
import { ArrowRight, DoorOpen, LoaderCircle } from 'lucide-react'

export default function JoinRoomCard({ onJoin, disabled }) {
  const [roomCode, setRoomCode] = useState('')
  const updateCode = (value) => setRoomCode(value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
  return <form className="action-card join-card" onSubmit={(event) => { event.preventDefault(); onJoin(roomCode) }}>
    <div className="card-icon icon-mint"><DoorOpen size={20} /></div>
    <div className="card-heading"><div><p className="eyebrow">PICK UP TOGETHER</p><h2>Join a room</h2></div></div>
    <p className="card-copy">Already have a room code? Enter it here to join your team.</p>
    <label className="field-label" htmlFor="room-code">6-character room code</label>
    <input id="room-code" className="text-field code-field" value={roomCode} onChange={(event) => updateCode(event.target.value)} placeholder="A B C 4 3 X" autoComplete="off" maxLength={6} required />
    <button className="button button-dark full-button" type="submit" disabled={disabled || roomCode.length !== 6}>{disabled ? <LoaderCircle className="spin" size={17} /> : <>Join room <ArrowRight size={17} /></>}</button>
  </form>
}
