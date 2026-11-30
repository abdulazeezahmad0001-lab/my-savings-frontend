import { useState } from 'react'
import Preloader from '../../../components/Preloader' // <-- CORRECT PATH
import { useDashboard } from '../../DashboardContext' // (Or whatever your context path is)
export default function AirtimePanel() {
  const { toast } = useDashboard()
  const [network, setNetwork] = useState('MTN')
  const [phone, setPhone] = useState('')
  const [amount, setAmount] = useState('')

  const handleBuy = (e: React.FormEvent) => {
    e.preventDefault()
    toast(`Successfully bought ₦${amount} airtime for ${phone} on ${network}`)
    setPhone('')
    setAmount('')
  }

  return (
    <div className="pn-stack">
      <h3 className="pn-sub">Buy Airtime</h3>
      <form onSubmit={handleBuy} className="pn-stack">
        <div>
          <label className="pn-label">Network</label>
          <div className="pn-chips" style={{ marginTop: 8 }}>
            {['MTN', 'Airtel', 'Glo', '9mobile'].map(net => (
              <button 
                type="button" 
                key={net} 
                onClick={() => setNetwork(net)} 
                className={network === net ? 'on' : ''}
                style={{ 
                  background: network === net ? 'var(--green)' : '#fff', 
                  color: network === net ? '#fff' : 'var(--green)' 
                }}
              >
                {net}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="pn-label">Phone Number</label>
          <input 
            type="tel" 
            value={phone} 
            onChange={e => setPhone(e.target.value)} 
            className="pn-input" 
            placeholder="08012345678" 
            required 
            style={{ marginTop: 8 }}
          />
        </div>
        <div>
          <label className="pn-label">Amount (₦)</label>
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
        <button type="submit" className="pn-btn" style={{ marginTop: 10 }}>Buy Now</button>
      </form>
    </div>
  )
}