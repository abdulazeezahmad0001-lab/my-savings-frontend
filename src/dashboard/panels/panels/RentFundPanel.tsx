
import { useState } from 'react'
import Preloader from '../../../components/Preloader' // <-- CORRECT PATH
import { useDashboard } from '../../DashboardContext' // (Or whatever your context path is)
export default function RentFundPanel() {
  const { toast } = useDashboard()
  const [amount, setAmount] = useState('')
  const [target, setTarget] = useState('')

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    toast(`Rent plan created: ₦${amount}/time, Target: ₦${target}`)
    setAmount('')
    setTarget('')
  }

  return (
    <div className="pn-stack">
      <h3 className="pn-sub">Create Rent Fund</h3>
      <form onSubmit={handleCreate} className="pn-stack">
        <div>
          <label className="pn-label">Savings Amount (Each time)</label>
          <input 
            type="number" 
            value={amount} 
            onChange={e => setAmount(e.target.value)} 
            className="pn-input" 
            placeholder="₦1,000" 
            required 
            style={{ marginTop: 8 }}
          />
        </div>
        <div>
          <label className="pn-label">Target Rent Amount</label>
          <input 
            type="number" 
            value={target} 
            onChange={e => setTarget(e.target.value)} 
            className="pn-input" 
            placeholder="₦800,000" 
            required 
            style={{ marginTop: 8 }}
          />
        </div>
        <button type="submit" className="pn-btn" style={{ marginTop: 10 }}>Start Plan</button>
      </form>
    </div>
  )
}