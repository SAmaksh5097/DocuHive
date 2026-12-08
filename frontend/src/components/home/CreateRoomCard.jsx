import { useState } from 'react'
import { ArrowUpRight, BookOpen, LoaderCircle } from 'lucide-react'

export default function CreateRoomCard({ onCreate, disabled }) {
  const [roomName, setRoomName] = useState('')
  return <form className="action-card create-card" onSubmit={(event) => { event.preventDefault(); onCreate(roomName.trim()) }}>
    <div className="card-icon icon-lilac"><BookOpen size={20} /></div>
    <div className="card-heading"><div><p className="eyebrow">START A SPACE</p><h2>Create a room</h2></div></div>
    <p className="card-copy">Bring your materials together and invite your study group.</p>
    <label className="field-label" htmlFor="room-name">Room name</label>
    <input id="room-name" className="text-field" value={roomName} onChange={(event) => setRoomName(event.target.value)} placeholder="e.g. Biology finals prep" maxLength={60} required />
    <button className="button button-primary full-button" type="submit" disabled={disabled || !roomName.trim()}>{disabled ? <LoaderCircle className="spin" size={17} /> : <>Create room <ArrowUpRight size={17} /></>}</button>
  </form>
}
