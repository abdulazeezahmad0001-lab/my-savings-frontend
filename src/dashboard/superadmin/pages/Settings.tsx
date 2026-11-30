import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { changePassword, updateProfile } from '../api'
import type { PageProps } from '../StaffConsole'
import { ROLE_LABEL } from '../types'
import { Avatar, Icon, cx, dTime, useAction, useToast } from '../ui'

const strength = (p: string) => { let s = 0; if (p.length >= 8) s++; if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^A-Za-z0-9]/.test(p) || p.length >= 12) s++; return s }
const LV = ['Too short', 'Weak', 'Okay', 'Good', 'Strong']

export default function SettingsPage({ me, theme, onTheme, sound, onSound }: PageProps & { theme: string; onTheme: (t: string) => void; sound: boolean; onSound: (v: boolean) => void }) {
  const toast = useToast()
  const { busy, run } = useAction()
  const [name, setName] = useState(me.name)
  const [phone, setPhone] = useState(me.phone)
  const [cur, setCur] = useState(''), [nw, setNw] = useState(''), [cf, setCf] = useState('')
  useEffect(() => { setName(me.name); setPhone(me.phone) }, [me.name, me.phone])
  const st = strength(nw)

  const saveProfile = async (e: FormEvent) => { e.preventDefault(); if (await run('p', () => updateProfile(name, phone), 'Profile updated.')) { me.name = name.trim(); me.phone = phone } }
  const savePass = async (e: FormEvent) => {
    e.preventDefault()
    if (nw !== cf) return toast('New passwords do not match.', 'err')
    if (await run('pw', () => changePassword(cur, nw, cf), 'Password changed.')) { setCur(''); setNw(''); setCf('') }
  }

  return (
    <div className="sc-settings">
      <section className="sc-card sc-idcard">
        <div className="cover" />
        <Avatar name={me.name} size={84} ring="on" />
        <h3>{me.name}</h3><p>{me.email || '—'}</p>
        <div className="chips"><span className="sc-badge info">{ROLE_LABEL[me.role]}</span><span className="sc-badge ok">Online</span></div>
        <dl><div><dt>Phone</dt><dd>{me.phone || '—'}</dd></div><div><dt>Last login</dt><dd>{me.lastLogin ? dTime(me.lastLogin) : '—'}</dd></div></dl>
      </section>

      <div className="col">
        <form className="sc-card pad" onSubmit={saveProfile}>
          <header className="sc-card-h"><div><h3>Edit profile</h3><p>How you appear to members and colleagues.</p></div></header>
          <label className="sc-lab">Full name<input value={name} onChange={e => setName(e.target.value)} required minLength={3} /></label>
          <label className="sc-lab">Phone<input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" /></label>
          <label className="sc-lab">Email<input value={me.email} readOnly className="ro" /></label>
          <button className="sc-btn primary" disabled={busy === 'p'}>{busy === 'p' ? 'Saving…' : 'Save profile'}</button>
        </form>

        <form className="sc-card pad" onSubmit={savePass}>
          <header className="sc-card-h"><div><h3>Change password</h3><p>Use at least 8 characters.</p></div></header>
          <label className="sc-lab">Current password<input type="password" value={cur} onChange={e => setCur(e.target.value)} required autoComplete="current-password" /></label>
          <label className="sc-lab">New password<input type="password" value={nw} onChange={e => setNw(e.target.value)} required minLength={8} autoComplete="new-password" /></label>
          <div className={cx('sc-strength', `s${st}`)} aria-live="polite"><i /><i /><i /><i /><span>{nw ? LV[st] : 'Strength'}</span></div>
          <label className="sc-lab">Confirm new password<input type="password" value={cf} onChange={e => setCf(e.target.value)} required minLength={8} autoComplete="new-password" /></label>
          <button className="sc-btn primary" disabled={busy === 'pw'}>{busy === 'pw' ? 'Updating…' : 'Update password'}</button>
        </form>

        <section className="sc-card pad">
          <header className="sc-card-h"><div><h3>Preferences</h3><p>Saved on this device.</p></div></header>
          <div className="sc-pref"><div><b>Theme</b><small>Light for the office, dark for late shifts.</small></div>
            <div className="sc-seg" role="group" aria-label="Theme">{['light', 'dark'].map(t => <button key={t} type="button" className={cx(theme === t && 'on')} onClick={() => onTheme(t)}><Icon name={t === 'dark' ? 'moon' : 'sun'} size={14} />{t === 'dark' ? 'Dark' : 'Light'}</button>)}</div></div>
          <div className="sc-pref"><div><b>Alert sound</b><small>A soft chime for new chats, replies and complaints.</small></div>
            <button type="button" className={cx('sc-switch', sound && 'on')} role="switch" aria-checked={sound} aria-label="Alert sound" onClick={() => onSound(!sound)}><i /></button></div>
        </section>
      </div>
    </div>
  )
}
