import { HashRouter, Route, Routes } from 'react-router-dom'
import { DataProvider } from './state/DataContext'
import { Layout } from './components/Layout'
import Home from './pages/Home'
import LogGame from './pages/LogGame'
import History from './pages/History'
import SessionDetail from './pages/SessionDetail'
import Players from './pages/Players'
import Games from './pages/Games'
import Settings from './pages/Settings'
import Stats from './pages/Stats'
import PlayerProfile from './pages/PlayerProfile'
import { EmptyState } from './components/ui'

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
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<EmptyState icon="🧭" title="Nothing here" />} />
          </Route>
        </Routes>
      </HashRouter>
    </DataProvider>
  )
}
