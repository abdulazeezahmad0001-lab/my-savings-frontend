import { useState } from 'react'
import Preloader from '../../../components/Preloader' // <-- CORRECT PATH
import { useDashboard } from '../../DashboardContext' // (Or whatever your context path is)

export default function FixedPlanPanel() {
  const { toast } = useDashboard()
  const [amount, setAmount] = useState('')
  const [months, setMonths] = useState(3)
  const [loading, setLoading] = useState(false)

  const handleLock = (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setTimeout(() => {
      setLoading(false)
      toast(`Successfully locked ₦${amount} for ${months} months!`)
      setAmount('')
    }, 1500)
  }

  return (
    <div className="pn-stack">
      <div className="pn-total">
        <small>Total in Fixed Plan</small>
        <strong>₦5,000.00</strong>
      </div>

      <h3 className="pn-sub">Lock Your Money</h3>
      <form onSubmit={handleLock} className="pn-stack">
        <div>
          <label className="pn-label">Amount to Lock</label>
          <input 
            type="number" 
            value={amount} 
            onChange={e => setAmount(e.target.value)} 
            className="pn-input" 
            placeholder="Minimum ₦1,000" 
            required 
            style={{ marginTop: 8 }}
          />
        </div>
        <div>
          <label className="pn-label">Duration</label>
          <div className="pn-chips" style={{ marginTop: 8 }}>
            {[1, 3, 6, 12].map(m => (
              <button 
                type="button" 
                key={m} 
                onClick={() => setMonths(m)} 
                className={months === m ? 'on' : ''}
                style={{ 
                  background: months === m ? 'var(--green)' : '#fff', 
                  color: months === m ? '#fff' : 'var(--green)' 
                }}
              >
                {m}M
              </button>
            ))}
          </div>
        </div>
        <button type="submit" className="pn-btn" disabled={loading}>
          {loading ? 'Locking...' : 'Lock Funds'}
        </button>
      </form>
    </div>
  )
}