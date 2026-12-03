import { useState } from 'react';
import { Link, useRouter } from '../router';
import { API_URL, networkMessage } from '../api';

export default function Register() {
  const { navigate } = useRouter();
  const [formData, setFormData] = useState({
    full_name: '', username: '', email: '', phone: '',
    password: '', confirmPassword: '', bvn: '', nin: '', referral_code: ''
  });
  
  const [idType, setIdType] = useState<'bvn' | 'nin' | 'skip'>('bvn');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const generatePassword = () => {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#';
    const bytes = new Uint32Array(12);
    crypto.getRandomValues(bytes);
    const p = Array.from(bytes, (b) => chars[b % chars.length]).join('');
    setFormData({ ...formData, password: p, confirmPassword: p });
    setShowPassword(true); // show it so the user can copy it
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: formData.full_name.trim(),
          username: formData.username.trim(),
          email: formData.email.trim().toLowerCase(),
          phone: formData.phone.trim(),
          password: formData.password,
          id_type: idType === 'skip' ? '' : idType,
          bvn: idType === 'bvn' ? formData.bvn : '',
          nin: idType === 'nin' ? formData.nin : '',
          referral_code: formData.referral_code
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || data.errors?.general || 'Registration failed');
      }

      // Save session and go to dashboard
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      navigate('/dashboard');

    } catch (err: any) {
      setError(err instanceof TypeError ? networkMessage() : err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4 font-sans py-8">
      <div className="w-full max-w-[1000px] bg-white rounded-[28px] overflow-hidden shadow-xl grid grid-cols-1 md:grid-cols-2">
        
        {/* Left Side - Branding */}
        <div className="hidden md:flex flex-col justify-center p-12 bg-gradient-to-br from-[#063d29] to-[#043321] text-white">
          <h2 className="text-4xl font-extrabold leading-tight mb-4">
            Build your future with <span className="text-[#f4c542]">confidence.</span>
          </h2>
          <p className="text-white/80 text-sm leading-relaxed mb-8">
            Create your account securely and take the first step toward your financial future.
          </p>
        </div>

        {/* Right Side - Form */}
        <div className="p-8 md:p-12">
          <div className="mb-8">
            <h1 className="text-2xl font-extrabold text-[#182c24]">Create Account</h1>
            <p className="text-gray-500 text-sm mt-1">Join TAKE A STEP today.</p>
          </div>

          {error && (
            <div className="bg-red-50 text-red-600 p-3 rounded-lg text-sm mb-4 border border-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleRegister} className="space-y-4">
            {/* KYC Toggle */}
            <div className="bg-[#f8faf8] p-4 rounded-xl border border-gray-200 mb-4">
              <label className="block text-xs font-bold text-gray-700 mb-2">KYC Verification (Optional)</label>
              <div className="flex gap-2 mb-3">
                {['bvn', 'nin', 'skip'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setIdType(type as any)}
                    className={`flex-1 py-2 text-xs font-bold rounded-lg border transition ${idType === type ? 'bg-[#07552f] text-white border-[#07552f]' : 'bg-white text-gray-600 border-gray-300'}`}
                  >
                    {type.toUpperCase()}
                  </button>
                ))}
              </div>
              {idType === 'bvn' && (
                <input type="text" name="bvn" maxLength={11} placeholder="Enter 11-digit BVN" onChange={handleChange} className="w-full p-3 rounded-lg border border-gray-300 outline-none focus:border-[#2eaa7b]" />
              )}
              {idType === 'nin' && (
                <input type="text" name="nin" maxLength={11} placeholder="Enter 11-digit NIN" onChange={handleChange} className="w-full p-3 rounded-lg border border-gray-300 outline-none focus:border-[#2eaa7b]" />
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Full Name</label>
                <input type="text" name="full_name" required onChange={handleChange} className="w-full p-3 rounded-lg border border-gray-300 outline-none focus:border-[#2eaa7b]" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Username</label>
                <input type="text" name="username" required onChange={handleChange} className="w-full p-3 rounded-lg border border-gray-300 outline-none focus:border-[#2eaa7b]" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Email Address</label>
              <input type="email" name="email" required onChange={handleChange} className="w-full p-3 rounded-lg border border-gray-300 outline-none focus:border-[#2eaa7b]" />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Phone Number</label>
              <input type="tel" name="phone" maxLength={11} required onChange={handleChange} className="w-full p-3 rounded-lg border border-gray-300 outline-none focus:border-[#2eaa7b]" />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Password</label>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} name="password" required minLength={8} onChange={handleChange} value={formData.password} className="w-full p-3 rounded-lg border border-gray-300 outline-none focus:border-[#2eaa7b] pr-20" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-12 top-3 text-xs font-bold text-gray-500">Show</button>
                <button type="button" onClick={generatePassword} className="absolute right-2 top-3 text-xs font-bold text-[#07552f]">Gen</button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Confirm Password</label>
              <input type="password" name="confirmPassword" required onChange={handleChange} value={formData.confirmPassword} className="w-full p-3 rounded-lg border border-gray-300 outline-none focus:border-[#2eaa7b]" />
            </div>

            <button type="submit" disabled={loading} className="w-full bg-[#07552f] text-white font-bold py-3 rounded-xl hover:bg-[#043d22] transition mt-4 disabled:opacity-70 disabled:cursor-not-allowed">
              {loading ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-gray-600">
            Already have an account? <Link to="/login" className="font-bold text-[#07552f] hover:underline">Log in</Link>
          </div>
        </div>
      </div>
    </div>
  );
}