import { BookOpenCheck } from 'lucide-react'

export default function Brand({ compact = false }) {
  return <div className="brand"><span className="brand-mark"><BookOpenCheck size={19} strokeWidth={2.2} /></span>{!compact && <span>DocuHive<span className="brand-dot">.</span></span>}</div>
}
