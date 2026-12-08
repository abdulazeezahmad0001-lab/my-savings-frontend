import { useState } from 'react';
import { Link } from '../router'; // Using your custom router's Link
import { homePathFor } from '../lib/roles';
import { API_URL, networkMessage } from '../api';

export default function Login() {
  // State for the 2-step form
  const [step, setStep] = useState<1 | 2>(1);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  
  // State for UI
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Function to navigate using your custom router
  const navigateTo = (path: string) => {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new Event('popstate'));
  };

  // Move to Step 2 (Password)
  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) {
      setError('Email address or phone number is required');
      return;
    }
    setError('');
    setStep(2);
  };

  // Submit to Node.js Backend
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Password is required');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: identifier.trim(), password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Login failed');
      }

      // Save Token & User to LocalStorage
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));

      // Role-Based Routing
      const targetPath = homePathFor(data.user.role);
      
      // Navigate using custom router
      navigateTo(targetPath);

    } catch (err: any) {
      // TEMPORARY DEBUG: shows which address the page uses. Remove after fixing the phone problem.
      setError(
        err instanceof TypeError
          ? `${networkMessage()} [${err.name}: ${err.message} | API: ${API_URL || '(same site)'} | Site: ${window.location.origin}]`
          : err.message
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4 font-sans py-8">
      <div className="w-full max-w-[1040px] min-h-[650px] grid grid-cols-1 md:grid-cols-2 bg-white rounded-[28px] overflow-hidden shadow-[0_28px_80px_rgba(21,57,43,0.09)]">
        
        {/* Left Panel - Branding (Hidden on Mobile) */}
        <div className="hidden md:flex flex-col justify-between p-[48px_42px] bg-gradient-to-br from-[#063d29] to-[#043321] text-white relative overflow-hidden">
          <div className="relative z-10">
            <div className="flex items-center gap-3 mb-12">
              <div className="w-[52px] h-[52px] bg-white/10 border border-white/20 rounded-[16px] flex items-center justify-center p-2">
                <span className="text-[#f4c542] font-extrabold text-xl">T</span>
              </div>
              <div>
                <div className="font-extrabold text-[15px] tracking-widest">TAKE A STEP</div>
                <div className="text-white/70 text-[11px] mt-1">Student & Low-Income Earner Savings</div>
              </div>
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-2 border border-[#f4c542]/40 rounded-full bg-white/10 text-[#ffe28a] text-[11px] font-bold tracking-wider uppercase backdrop-blur-sm">
              <span className="w-2 h-2 rounded-full bg-[#f4c542]"></span>
              Your savings journey starts here
            </div>

            <h2 className="mt-6 text-[40px] font-extrabold leading-tight text-white tracking-tight">
              Small steps.<br />
              <span className="text-[#f4c542]">Stronger future.</span>
            </h2>
            <p className="mt-4 text-white/80 text-[14px] leading-relaxed max-w-[350px]">
              A smarter way to build your savings, stay on track with your goals, and move confidently toward the future you want.
            </p>
          </div>
          
          <div className="relative z-10 text-white/70 text-[11px]">
            Save today. Build tomorrow. Take a step toward your future.
          </div>
        </div>

        {/* Right Panel - Form */}
        <div className="flex items-center justify-center p-[32px] md:p-[52px_48px]">
          <div className="w-full max-w-[360px]">
            
            <div className="mb-8">
              <h1 className="text-[30px] font-extrabold text-[#182c24] leading-tight tracking-tight">
                Welcome back<span className="text-[#f4c542]">.</span>
              </h1>
              <p className="text-[#758078] text-[13.5px] mt-2">
                {step === 1 
                  ? 'Enter your email address or phone number to get started.'
                  : 'Enter your password to securely access your account.'}
              </p>
            </div>

            {error && (
              <div className="bg-[#fff4f3] text-[#b42318] border border-[#f4d2cf] p-3 rounded-xl text-[12.5px] mb-4 flex gap-2 items-start">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mt-0.5 shrink-0"><path d="M12 3 22 21H2L12 3Z"/><path d="M12 9v5m0 3h.01"/></svg>
                <span>{error}</span>
              </div>
            )}

            {/* STEP 1: Identifier */}
            {step === 1 && (
              <form onSubmit={handleContinue} className="space-y-4">
                <div>
                  <label className="block text-[12px] font-bold text-[#334a40] mb-2">
                    Email address or phone number
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="e.g. name@example.com or 080…"
                      className="w-full h-[51px] px-4 border border-[#dfe8e3] rounded-xl outline-none focus:border-[#2eaa7b] focus:ring-4 focus:ring-[#087f5b]/10 transition text-[15px]"
                      autoFocus
                    />
                  </div>
                  <small className="block mt-2 text-[11px] text-[#89948c]">
                    Use the email or phone number linked to your account.
                  </small>
                </div>
                
                <button
                  type="submit"
                  className="w-full h-[52px] bg-[#07552f] hover:bg-[#043d22] text-white font-bold text-[14px] rounded-xl flex items-center justify-center gap-2 transition"
                >
                  Continue
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
                </button>
              </form>
            )}

            {/* STEP 2: Password */}
            {step === 2 && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="flex items-center gap-3 p-2 border border-[#e5ece6] rounded-xl bg-[#f8faf8]">
                  <div className="w-8 h-8 rounded-lg bg-[#e8f2e9] text-[#07552f] flex items-center justify-center shrink-0">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-6 8-6s8 2 8 6"/></svg>
                  </div>
                  <span className="text-[12px] font-semibold text-[#42564a] truncate flex-1">{identifier}</span>
                  <button type="button" onClick={() => setStep(1)} className="text-[11px] font-bold text-[#07552f] hover:underline px-2">
                    Change
                  </button>
                </div>

                <div>
                  <label className="block text-[12px] font-bold text-[#334a40] mb-2">
                    Your password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full h-[51px] px-4 pr-12 border border-[#dfe8e3] rounded-xl outline-none focus:border-[#2eaa7b] focus:ring-4 focus:ring-[#087f5b]/10 transition text-[15px]"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2 top-2 h-[43px] w-[43px] flex items-center justify-center text-[#82928a] hover:text-[#07552f] rounded-lg transition"
                    >
                      {showPassword ? (
                         <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/></svg>
                      ) : (
                         <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between mb-4">
                  <label className="flex items-center gap-2 text-[12px] font-medium text-[#62736b] cursor-pointer">
                    <input type="checkbox" className="w-4 h-4 rounded border-gray-300 text-[#07552f] focus:ring-[#07552f]" />
                    Remember me
                  </label>
                  <Link to="/forgot-password" className="text-[12px] font-bold text-[#07552f] hover:underline">
                    Forgot password?
                  </Link>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[52px] bg-[#07552f] hover:bg-[#043d22] text-white font-bold text-[14px] rounded-xl flex items-center justify-center gap-2 transition disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  {loading ? (
                    <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin"></span>
                  ) : (
                    <>
                      Sign in securely
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
                    </>
                  )}
                </button>
                
                <button 
                  type="button" 
                  onClick={() => setStep(1)} 
                  className="w-full text-center text-[12px] font-semibold text-[#6f7e73] hover:text-[#07552f] mt-2 flex items-center justify-center gap-1"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
                  Back to email or phone
                </button>
              </form>
            )}

            {/* Bottom Links */}
            <div className="mt-6 pt-6 border-t border-[#e8eeeb]">
              <Link 
                to="/register"
                className="w-full h-[49px] flex items-center justify-center gap-2 border border-[#dce8e1] rounded-xl text-[13px] font-bold text-[#225b43] hover:bg-[#f5fbf7] hover:border-[#9bd6b8] transition"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14"/></svg>
                Create an account
              </Link>
            </div>

            <div className="mt-6 flex items-center justify-center gap-2 text-[10.5px] text-[#8a9991]">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3 20 6v5c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6l8-3Z"/><path d="m9 12 2 2 4-4"/></svg>
              Secure sign-in · Your information stays protected
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}