import { BookOpenCheck } from 'lucide-react'
import { Link } from 'react-router'

export default function Brand({ compact = false }) {
  return <Link to="/" className="brand" aria-label="DocuHive home"><span className="brand-mark"><BookOpenCheck size={19} strokeWidth={2.2} /></span>{!compact && <span>DocuHive<span className="brand-dot">.</span></span>}</Link>
}
