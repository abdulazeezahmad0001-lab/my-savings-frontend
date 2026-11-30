import { useState } from 'react'
import Preloader from '../../../components/Preloader' // <-- CORRECT PATH
import { useDashboard } from '../../DashboardContext' // (Or whatever your context path is)

export default function SmallSmallPanel() {
  const { toast } = useDashboard()
  const [amount, setAmount] = useState('')
  const [freq, setFreq] = useState('daily')

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault()
    toast(`Started Auto-Save of ₦${amount} (${freq})`)
    setAmount('')
  }

  return (
    <div className="pn-stack">
      <div className="pn-total">
        <small>Total Saved</small>
        <strong>₦1,500.00</strong>
      </div>

      <h3 className="pn-sub">Start New Plan</h3>
      <form onSubmit={handleStart} className="pn-stack">
        <div>
          <label className="pn-label">How much each time?</label>
          <input 
            type="number" 
            value={amount} 
            onChange={e => setAmount(e.target.value)} 
            className="pn-input" 
            placeholder="1000" 
            required 
            style={{ marginTop: 8 }}
          />
        </div>
        <div>
          <label className="pn-label">How often?</label>
          <div className="pn-chips" style={{ marginTop: 8 }}>
            {['daily', 'weekly', 'monthly'].map(f => (
              <button 
                type="button" 
                key={f} 
                onClick={() => setFreq(f)} 
                className={freq === f ? 'on' : ''}
                style={{ 
                  background: freq === f ? 'var(--green)' : '#fff', 
                  color: freq === f ? '#fff' : 'var(--green)' 
                }}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
        <button type="submit" className="pn-btn" style={{ marginTop: 10 }}>Start Saving</button>
      </form>
    </div>
  )
}