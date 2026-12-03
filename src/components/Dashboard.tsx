// src/components/Dashboard.tsx
import { useState, useEffect } from 'react';
import { useRouter } from '../router';
import Preloader from './Preloader';
import { API_URL } from '../api';
import {
  FiHome, FiUser, FiLogOut,
  FiSend, FiPlus, FiBell, FiHelpCircle, FiArrowLeft, FiFileText, FiCreditCard
} from 'react-icons/fi';

// Import Panels
import AirtimePanel from '../dashboard/panels/plans/AirtimePanel';
import SmallSmallPanel from '../dashboard/panels/plans/SmallSmallPanel';
import FixedPlanPanel from '../dashboard/panels/plans/FixedPlanPanel';
import EmergencyFundPanel from '../dashboard/panels/plans/EmergencyFundPanel';
import RentFundPanel from '../dashboard/panels/plans/RentFundPanel';


type PanelId = 'airtime' | 'small-small' | 'fixed-plan' | 'emergency-fund' | 'rent-fund' | 'profile' | 'support' | null;

export default function Dashboard() {
  const { navigate } = useRouter();
  const [user, setUser] = useState<any>(null);
  const [balances, setBalances] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activePanel, setActivePanel] = useState<PanelId>(null);
  
  const dummyTxns = [
    { id: 1, label: 'Withdrawal', amount: 10000, type: 'out', date: '26 Oct 2026', status: 'Pending' },
    { id: 2, label: 'Withdrawal', amount: 5000, type: 'out', date: '24 Oct 2026', status: 'Pending' },
    { id: 3, label: 'Withdrawal', amount: 10000, type: 'out', date: '24 Oct 2026', status: 'Completed' },
  ];

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (!storedUser) {
      navigate('/login');
      return;
    }
    setUser(JSON.parse(storedUser));

    // Fetch actual balances
    const fetchBalances = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${API_URL}/api/wallet/balance`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          setBalances(data.balances);
        }
      } catch (err) {
        console.error('Failed to load balances');
      } finally {
        setLoading(false);
      }
    };
    fetchBalances();
  }, [navigate]);

  const handleLogout = () => {
    localStorage.clear();
    navigate('/login');
  };

  if (loading) return <Preloader label="Loading your dashboard..." />;

  return (
    <div className="min-h-screen bg-[#f2f7f3] flex font-sans text-[#17251e]">
      
      {/* SIDEBAR - Exact PHP Layout */}
      <aside className="w-[260px] bg-white border-r border-[#e8eee9] flex-col h-screen fixed top-0 left-0 overflow-y-auto hidden md:flex z-20">
        <div className="p-6">
          <div className="text-xl font-extrabold text-[#07552f] tracking-widest flex items-center gap-2">
            <img src="/logo.jpg" alt="Logo" className="w-8 h-8 rounded-lg object-cover" />
            TAKE A STEP
          </div>
        </div>

        <div className="px-4 flex-1 space-y-1">
          <SidebarBtn icon={<FiHome />} label="Overview" active />
          <SidebarBtn icon={<FiCreditCard />} label="My plans" onClick={() => setActivePanel('small-small')} />
          <SidebarBtn icon={<FiFileText />} label="Transactions" />
          <SidebarBtn icon={<FiSend />} label="Loans" />
          <SidebarBtn icon={<FiBell />} label="Notifications" count={16} />
          <SidebarBtn icon={<FiUser />} label="My profile" onClick={() => setActivePanel('profile')} />
        </div>

        <div className="p-4 mt-auto">
          <div className="bg-[#07552f] text-white p-5 rounded-2xl mb-4">
            <h4 className="font-bold text-sm mb-1">Need a hand?</h4>
            <p className="text-xs text-white/80 mb-3">We are here to help you make every step count.</p>
            <button onClick={() => setActivePanel('support')} className="text-[#f4c542] text-xs font-bold flex items-center gap-1 hover:underline">Contact support →</button>
          </div>
          <button onClick={handleLogout} className="w-full flex items-center gap-3 px-4 py-3 text-red-600 font-bold text-sm rounded-xl hover:bg-red-50 transition">
            <FiLogOut /> Sign out
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="flex-1 md:ml-[260px] p-4 md:p-8">
        
        {/* HEADER - Exact PHP Layout */}
        <header className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-2xl font-extrabold text-[#043d22]">Good evening, {user?.full_name?.split(' ')[0]}</h1>
            <p className="text-sm text-gray-500">{new Date().toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => setActivePanel('support')} className="w-10 h-10 bg-white rounded-xl shadow-sm border border-gray-100 flex items-center justify-center text-gray-600 hover:text-[#07552f] transition">
              <FiHelpCircle size={20} />
            </button>
            <button className="w-10 h-10 bg-white rounded-xl shadow-sm border border-gray-100 flex items-center justify-center text-gray-600 relative">
              <FiBell size={20} />
              <span className="absolute top-1 right-1 w-4 h-4 bg-[#f4c542] rounded-full border-2 border-white text-[9px] flex items-center justify-center font-bold">9+</span>
            </button>
            <div onClick={() => setActivePanel('profile')} className="w-10 h-10 rounded-full bg-[#07552f] text-white flex items-center justify-center font-bold shadow-md cursor-pointer">
              {user?.full_name?.charAt(0)}
            </div>
          </div>
        </header>

        {/* WALLET & TRANSACTIONS HERO */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-8">
          
          {/* Wallet */}
          <div className="lg:col-span-7 bg-gradient-to-br from-[#064328] to-[#0b6840] text-white p-6 rounded-3xl shadow-xl relative overflow-hidden">
            <div className="absolute -right-20 -top-20 w-64 h-64 border border-[#f4c542]/20 rounded-full"></div>
            <div className="relative z-10 flex justify-between items-start">
              <div>
                <span className="text-sm text-white/80 font-bold mb-2 flex items-center gap-2">💳 Main wallet</span>
                <p className="text-xs text-white/60 mb-1">Available balance</p>
                <h2 className="text-4xl md:text-5xl font-extrabold mb-2 tracking-tight">
                  ₦{balances?.wallet?.toLocaleString() || '695,558.50'}
                </h2>
                <p className="text-xs bg-white/10 inline-block px-3 py-1 rounded-full mb-6 border border-white/20">
                  Flutterwave MFB · 9201215669
                </p>
              </div>
              <button className="w-8 h-8 bg-white/10 rounded-full flex items-center justify-center text-white/70 hover:bg-white/20">👁️</button>
            </div>
            
            <div className="flex gap-2 mt-2">
              <button className="bg-[#f4c542] hover:bg-[#ffda69] text-[#173d28] px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition flex-1 justify-center"><FiPlus /> Add money</button>
              <button className="bg-white/10 hover:bg-white/20 px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition flex-1 justify-center"><FiSend /> Send</button>
              <button className="bg-white/10 hover:bg-white/20 px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition flex-1 justify-center">Withdraw</button>
              <button className="bg-white/10 hover:bg-white/20 px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition flex-1 justify-center">Loan</button>
            </div>
          </div>

          {/* Transactions List */}
          <div className="lg:col-span-5 bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-[#043d22]">Recent transactions</h3>
              <button className="text-sm text-[#07552f] font-bold hover:underline">View all</button>
            </div>
            
            <div className="flex-1 flex flex-col gap-2">
              {dummyTxns.map((tx) => (
                <div key={tx.id} className="flex items-center gap-3 p-2 rounded-xl hover:bg-gray-50">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm ${tx.type === 'out' ? 'bg-red-50 text-red-500' : 'bg-green-50 text-green-600'}`}>
                    {tx.type === 'out' ? '↓' : '↑'}
                  </div>
                  <div className="flex-1">
                    <p className="font-bold text-sm text-gray-800">{tx.label}</p>
                    <p className="text-[11px] text-gray-400">
                      {tx.date} {tx.status === 'Pending' && <span className="text-amber-500 font-bold">· Pending</span>}
                    </p>
                  </div>
                  <p className={`font-extrabold text-sm ${tx.type === 'out' ? 'text-red-500' : 'text-green-600'}`}>
                    {tx.type === 'out' ? '-' : '+'}₦{tx.amount.toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* QUICK ACTIONS (Plans) */}
        <div className="mb-8">
          <div className="flex justify-between items-end mb-4">
            <div>
              <h3 className="font-bold text-xl text-[#043d22]">Quick actions</h3>
              <p className="text-sm text-gray-500">Choose a plan that fits your next step.</p>
            </div>
            <button className="text-sm font-bold text-[#07552f]">See all</button>
          </div>
          
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { id: 'small-small', label: 'Small Small', icon: '🔄' },
              { id: 'fixed-plan', label: 'Fixed Plan', icon: '📝' },
              { id: 'special-plan', label: 'Special Plan', icon: '⭐' },
              { id: 'business', label: 'Business / Start-up', icon: '💼' },
              { id: 'emergency-fund', label: 'Emergency Fund', icon: '🛡️' },
              { id: 'education', label: 'Education', icon: '🎓' },
            ].map((action) => (
              <button 
                key={action.id}
                onClick={() => setActivePanel(action.id as PanelId)}
                className="bg-white p-5 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center justify-center gap-3 hover:-translate-y-1 hover:shadow-md transition duration-300"
              >
                <div className="w-12 h-12 bg-[#edf7f0] rounded-full flex items-center justify-center text-2xl">{action.icon}</div>
                <span className="text-xs font-bold text-gray-800 text-center">{action.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* REWARDS */}
        <div className="mb-8">
          <h3 className="font-bold text-xl text-[#043d22] mb-4">My Rewards</h3>
          <div className="bg-gradient-to-r from-[#064328] to-[#07552f] rounded-3xl p-6 md:p-8 text-white flex flex-col md:flex-row items-center justify-between shadow-lg">
            <div className="mb-4 md:mb-0">
              <span className="text-sm font-bold text-[#f4c542] uppercase tracking-wider mb-2 block">Available Tokens</span>
              <h2 className="text-4xl font-extrabold mb-2">1,250 <span className="text-lg font-medium text-white/60">pts</span></h2>
              <p className="text-white/70 text-sm">Claim your tokens into any savings plan.</p>
            </div>
            <div className="flex gap-3">
              <button className="bg-[#f4c542] text-[#173d28] px-6 py-3 rounded-xl font-bold text-sm shadow-lg hover:bg-[#ffda69] transition">Claim Rewards</button>
              <button className="bg-white/10 px-6 py-3 rounded-xl font-bold text-sm hover:bg-white/20 transition">Refer & Earn</button>
            </div>
          </div>
        </div>

      </main>

      {/* FLOATING CHAT BUTTON (From PHP) */}
      <button onClick={() => setActivePanel('support')} className="fixed bottom-6 right-6 w-14 h-14 bg-[#07552f] text-white rounded-full flex items-center justify-center shadow-2xl hover:bg-[#043d22] transition z-50">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.6-5A8.5 8.5 0 1 1 21 11.5Z"/></svg>
      </button>

      {/* SLIDE-OVER PANELS */}
      {activePanel && (
        <div className="fixed inset-0 z-[100] flex justify-end bg-black/40 backdrop-blur-sm animate-fade-in" onClick={() => setActivePanel(null)}>
          <div 
            className="w-full max-w-[520px] h-full bg-[#f8faf8] shadow-2xl flex flex-col animate-slide-left"
            onClick={(e) => e.stopPropagation()} 
          >
            <div className="bg-white border-b border-gray-200 p-4 flex items-center gap-4">
              <button onClick={() => setActivePanel(null)} className="w-10 h-10 bg-[#edf7f0] text-[#07552f] rounded-xl flex items-center justify-center hover:bg-[#d6ebd9] transition">
                <FiArrowLeft size={20} />
              </button>
              <h2 className="text-xl font-bold text-[#043d22] capitalize">
                {activePanel.replace('-', ' ')}
              </h2>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {activePanel === 'airtime' && <AirtimePanel />}
              {activePanel === 'small-small' && <SmallSmallPanel />}
              {activePanel === 'fixed-plan' && <FixedPlanPanel />}
              {activePanel === 'emergency-fund' && <EmergencyFundPanel />}
              {activePanel === 'rent-fund' && <RentFundPanel />}
              
              {activePanel === 'support' && (
                <div className="bg-white p-6 rounded-2xl border border-gray-200 text-center">
                  <FiHelpCircle size={40} className="mx-auto text-[#07552f] mb-3" />
                  <h3 className="font-bold text-lg mb-2">Customer Support</h3>
                  <p className="text-sm text-gray-500">Live chat and ticket support will go here.</p>
                </div>
              )}

              {activePanel === 'profile' && (
                <div className="bg-white p-6 rounded-2xl border border-gray-200 text-center">
                  <FiUser size={40} className="mx-auto text-[#07552f] mb-3" />
                  <h3 className="font-bold text-lg mb-2">My Profile</h3>
                  <p className="text-sm text-gray-500">{user?.email}</p>
                  <button onClick={handleLogout} className="mt-4 bg-red-50 text-red-600 px-6 py-2 rounded-xl font-bold">Logout</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SidebarBtn({ icon, label, active, count, onClick }: { icon: React.ReactNode, label: string, active?: boolean, count?: number, onClick?: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition text-left font-semibold ${
        active ? 'bg-[#07552f] text-white shadow-md' : 'text-[#44594d] hover:bg-[#edf7f0] hover:text-[#07552f]'
      }`}
    >
      <span className="text-lg">{icon}</span>
      <span className="flex-1">{label}</span>
      {count && <span className="bg-[#f4c542] text-[#173d28] text-xs font-extrabold px-2 py-0.5 rounded-full">{count}</span>}
    </button>
  );
}