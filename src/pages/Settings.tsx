import { useState } from 'react'
import { LogIn, LogOut, Moon, RefreshCw, Shield, Sun } from 'lucide-react'
import { useData } from '../state/DataContext'
import { useTheme } from '../components/theme'
import { ErrorText, PageHeader, errorMessage } from '../components/ui'
import { DataTools } from '../components/DataTools'

export default function Settings() {
  const { user, isAdmin, signIn, signOut, mode, refresh } = useData()
  const { theme, toggle } = useTheme()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showLogin, setShowLogin] = useState(false)

  async function login(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await signIn(email, password)
      setPassword('')
      setShowLogin(false)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="animate-fade-up flex flex-col gap-4">
      <PageHeader title="Settings" />

      <section className="card flex items-center justify-between">
        <div>
          <div className="font-bold">Theme</div>
          <div className="muted text-sm">{theme === 'dark' ? 'Dark' : 'Light'}</div>
        </div>
        <button className="btn-secondary" onClick={toggle}>
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          {theme === 'dark' ? 'Light' : 'Dark'}
        </button>
      </section>

      {mode === 'live' && (
        <section className="card flex items-center justify-between">
          <div>
            <div className="font-bold">Refresh data</div>
            <div className="muted text-sm">Pull the latest games from the server</div>
          </div>
          <button className="btn-secondary" onClick={() => void refresh()}>
            <RefreshCw size={16} /> Refresh
          </button>
        </section>
      )}

      <DataTools />

      <section className="card">
        {user ? (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-bold">
                <Shield size={16} className={isAdmin ? 'text-green-500' : 'text-amber-500'} />
                {isAdmin ? 'Admin' : 'Signed in (not admin)'}
              </div>
              <div className="muted truncate text-sm">{user.email}</div>
              {!isAdmin && (
                <div className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                  This account isn't set as the admin. See SETUP.md, step 4.
                </div>
              )}
            </div>
            <button className="btn-secondary shrink-0" onClick={() => void signOut()}>
              <LogOut size={16} /> Log out
            </button>
          </div>
        ) : mode === 'demo' ? (
          <div className="muted text-sm">Admin login is available once Supabase is connected.</div>
        ) : showLogin ? (
          <form onSubmit={login} className="flex flex-col gap-3">
            <div className="font-bold">Admin login</div>
            <input className="input" type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <ErrorText>{error}</ErrorText>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setShowLogin(false)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy}>
                <LogIn size={16} /> {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </div>
          </form>
        ) : (
          <button className="muted flex items-center gap-1.5 text-sm hover:underline" onClick={() => setShowLogin(true)}>
            <LogIn size={14} /> Admin login
          </button>
        )}
      </section>

      <p className="muted text-center text-xs">Bragboard · made for game night</p>
    </div>
  )
}
