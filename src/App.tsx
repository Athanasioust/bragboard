import { lazy } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { DataProvider } from './state/DataContext'
import { Layout } from './components/Layout'
import { EmptyState } from './components/ui'
import Home from './pages/Home'
import LogGame from './pages/LogGame'
import History from './pages/History'

// Chart-heavy and rarely used screens load on demand (they are still precached for offline use).
const SessionDetail = lazy(() => import('./pages/SessionDetail'))
const Players = lazy(() => import('./pages/Players'))
const PlayerProfile = lazy(() => import('./pages/PlayerProfile'))
const Games = lazy(() => import('./pages/Games'))
const Stats = lazy(() => import('./pages/Stats'))
const Wrapped = lazy(() => import('./pages/Wrapped'))
const Achievements = lazy(() => import('./pages/Achievements'))
const Feed = lazy(() => import('./pages/Feed'))
const Settings = lazy(() => import('./pages/Settings'))

export default function App() {
  return (
    <DataProvider>
      <HashRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="log" element={<LogGame />} />
              <Route path="log/:id" element={<LogGame />} />
              <Route path="history" element={<History />} />
              <Route path="session/:id" element={<SessionDetail />} />
              <Route path="stats" element={<Stats />} />
              <Route path="players" element={<Players />} />
              <Route path="players/:id" element={<PlayerProfile />} />
              <Route path="games" element={<Games />} />
              <Route path="wrapped" element={<Wrapped />} />
              <Route path="achievements" element={<Achievements />} />
              <Route path="feed" element={<Feed />} />
              <Route path="settings" element={<Settings />} />
              <Route path="*" element={<EmptyState icon="🧭" title="Nothing here" />} />
            </Route>
          </Routes>
      </HashRouter>
    </DataProvider>
  )
}
