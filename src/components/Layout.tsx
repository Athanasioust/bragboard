import { NavLink, Outlet, Link, useLocation, useNavigationType } from 'react-router-dom'
import { Suspense, useEffect } from 'react'
import { Activity, BarChart3, Dices, History, Home, PlusCircle, Settings, Sparkles, Trophy, Users, WifiOff } from 'lucide-react'
import { useData } from '../state/DataContext'
import { rememberedScroll } from '../lib/scrollMemory'

interface NavItem {
  to: string
  label: string
  icon: typeof Home
  adminOnly?: boolean
}

const MOBILE_NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/log', label: 'Log', icon: PlusCircle, adminOnly: true },
  { to: '/history', label: 'History', icon: History },
  { to: '/stats', label: 'Stats', icon: BarChart3 },
  { to: '/players', label: 'Players', icon: Users },
]

const DESKTOP_NAV: NavItem[] = [
  ...MOBILE_NAV,
  { to: '/achievements', label: 'Achievements', icon: Trophy },
  { to: '/feed', label: 'Live Feed', icon: Activity },
  { to: '/games', label: 'Games', icon: Dices },
  { to: '/wrapped', label: 'Wrapped', icon: Sparkles },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export function Layout() {
  const { isAdmin, mode, stale } = useData()
  const { pathname, key } = useLocation()
  const navigationType = useNavigationType()
  const visible = (items: NavItem[]) => items.filter((i) => !i.adminOnly || isAdmin)

  useEffect(() => {
    // Block body on purpose: newer browsers return a Promise from scrollTo,
    // which React would mistake for a cleanup function.
    // Back / Forward returns to the remembered position, for pages that save one.
    window.scrollTo(0, navigationType === 'POP' ? rememberedScroll(key) : 0)
  }, [pathname])

  return (
    <div className="min-h-dvh md:flex">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-slate-200 p-4 md:flex dark:border-white/10">
        <Link to="/" className="mb-6 flex items-center gap-2 px-2 text-xl font-black tracking-tight">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-8 w-8" />
          Bragboard
        </Link>
        <nav className="flex flex-col gap-1">
          {visible(DESKTOP_NAV).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                  isActive
                    ? 'bg-brand-500/15 text-brand-600 dark:text-brand-400'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
                }`
              }
            >
              <item.icon size={18} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="muted mt-auto px-2 text-xs">{isAdmin ? 'Signed in as admin' : 'Viewing'}</div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Mobile top bar */}
        <header className="pt-safe sticky top-0 z-30 border-b border-slate-200 bg-slate-50/85 backdrop-blur-lg md:hidden dark:border-white/10 dark:bg-[#0b0f1a]/85">
          <div className="flex h-14 items-center justify-between gap-2 px-4">
            <Link to="/" className="flex min-w-0 items-center gap-2 text-lg font-black tracking-tight">
              <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-7 w-7" />
              Bragboard
            </Link>
            {/* Less used pages, icons only: still fits at 360px wide. */}
            <div className="flex shrink-0 items-center gap-0.5">
              <NavLink to="/achievements" className="btn-ghost p-2" aria-label="Achievements" title="Achievements">
                <Trophy size={20} />
              </NavLink>
              <NavLink to="/games" className="btn-ghost p-2" aria-label="Games">
                <Dices size={20} />
              </NavLink>
              <NavLink to="/wrapped" className="btn-ghost p-2" aria-label="Wrapped">
                <Sparkles size={20} />
              </NavLink>
              <NavLink to="/settings" className="btn-ghost p-2" aria-label="Settings">
                <Settings size={20} />
              </NavLink>
            </div>
          </div>
        </header>

        {(mode === 'demo' || stale) && (
          <div className="mx-auto max-w-5xl px-4 pt-3">
            <div className="flex items-center gap-2 rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300">
              {stale ? (
                <>
                  <WifiOff size={14} /> Offline: showing the last saved data.
                </>
              ) : (
                <>Demo mode: sample data, edits are not saved. Add your Supabase keys to go live (see SETUP.md).</>
              )}
            </div>
          </div>
        )}

        <main className="mx-auto max-w-5xl px-4 pt-4 pb-28 md:px-8 md:pt-8 md:pb-12">
          <Suspense fallback={<div className="muted py-16 text-center text-sm">Loading…</div>}>
            <Outlet />
          </Suspense>
        </main>

        {/* Mobile bottom nav */}
        <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/90 backdrop-blur-lg md:hidden dark:border-white/10 dark:bg-[#0f1424]/90">
          <div className="flex h-16 items-stretch">
            {visible(MOBILE_NAV).map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
                    isActive ? 'text-brand-600 dark:text-brand-400' : 'text-slate-500 dark:text-slate-400'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <item.icon size={item.to === '/log' ? 26 : 22} strokeWidth={isActive ? 2.5 : 2} />
                    {item.label}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    </div>
  )
}
