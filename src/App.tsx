import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { DataProvider, useData } from './store/data'
import { ToastProvider } from './store/toast'
import { CelebrationProvider } from './store/celebrate'
import { PrefsProvider } from './store/prefs'
import { UploadProvider } from './store/uploads'
import { ConfirmProvider, PageLoader } from './components/ui'
import { Layout } from './components/Layout'
import { backend } from './lib/backend'
import Login from './pages/Login'
import Home from './pages/Home'
import BoardPage from './pages/BoardPage'
import Timeline from './pages/Timeline'
import MonthlyReset from './pages/MonthlyReset'
import MemoryWall from './pages/MemoryWall'
import DreamJar from './pages/DreamJar'
import Badges from './pages/Badges'
import ActivityPage from './pages/ActivityPage'
import SettingsPage from './pages/SettingsPage'
import OurHome from './pages/OurHome'
import Experiences from './pages/Experiences'
import Milestones from './pages/Milestones'
import Wrapped from './pages/Wrapped'
import { SoundtrackLayout, SoundtrackOverview, SpotifyCallback } from './pages/soundtrack/Layout'
import SongOfMonthPage from './pages/soundtrack/SongOfMonth'
import PlaylistPage from './pages/soundtrack/Playlist'
import AlbumsPage from './pages/soundtrack/Albums'
import RemindPage from './pages/soundtrack/Remind'
import DiaryPage from './pages/soundtrack/Diary'

// the calendar and the map are big; they load only when opened
const CalendarPage = lazy(() => import('./pages/CalendarPage'))
const MapPage = lazy(() => import('./pages/MapPage'))
const RecipesPage = lazy(() => import('./pages/kitchen/Recipes'))
const PlannerPage = lazy(() => import('./pages/kitchen/Planner'))
const ShoppingPage = lazy(() => import('./pages/kitchen/Shopping'))
const PantryPage = lazy(() => import('./pages/kitchen/Pantry'))
const InsightsPage = lazy(() => import('./pages/kitchen/Insights'))
const FinOverview = lazy(() => import('./pages/finance/Overview'))
const FinTransactions = lazy(() => import('./pages/finance/Transactions'))
const FinAccounts = lazy(() => import('./pages/finance/Accounts'))
const FinBudgets = lazy(() => import('./pages/finance/Budgets'))
const FinSavings = lazy(() => import('./pages/finance/Savings'))
const FinRecurring = lazy(() => import('./pages/finance/Recurring'))
const FinSplits = lazy(() => import('./pages/finance/Splits'))
const FinWhatIf = lazy(() => import('./pages/finance/WhatIf'))
const FinInsights = lazy(() => import('./pages/finance/Insights'))
const FutureOverview = lazy(() => import('./pages/future/Overview'))
const FutureExperiences = lazy(() => import('./pages/future/Experiences'))
const FutureExperience = lazy(() => import('./pages/future/ExperienceDetail'))
const FutureLetters = lazy(() => import('./pages/future/Letters'))
const FutureLetter = lazy(() => import('./pages/future/Letter'))
const FutureRewards = lazy(() => import('./pages/future/Rewards'))

const S = ({ children }: { children: React.ReactNode }) => <SoundtrackLayout>{children}</SoundtrackLayout>

export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <DataProvider>
          <PrefsProvider>
            <UploadProvider>
              <CelebrationProvider>
                <Gate />
              </CelebrationProvider>
            </UploadProvider>
          </PrefsProvider>
        </DataProvider>
      </ConfirmProvider>
    </ToastProvider>
  )
}

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function Gate() {
  const { authReady, user, loading, loadError, me, reload } = useData()
  if (!authReady) return <PageLoader />
  if (!user) return <Login />
  if (loading) return <PageLoader />
  if (loadError)
    return (
      <Problem title="We couldn’t open the board" body={`The database answered: “${loadError}”. If this is a fresh setup, run every SQL file in supabase/migrations (001 → 006) in order. “Permission denied” usually means 005_grants.sql hasn’t been run yet.`}>
        <button className="btn-primary" onClick={reload}>Try again</button>
      </Problem>
    )
  if (!me)
    return (
      <Problem title="This board is private" body="You’re signed in, but this account isn’t one of the two allowed members. Check the e-mails in the allowed_members table.">
        <button className="btn-primary" onClick={() => backend.signOut()}>Sign out</button>
      </Problem>
    )
  return (
    <Layout>
      <ScrollTop />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/vision/:theme" element={<BoardPage />} />
        <Route path="/timeline" element={<Timeline />} />
        <Route path="/calendar" element={<Suspense fallback={<PageLoader />}><CalendarPage /></Suspense>} />
        <Route path="/map" element={<Suspense fallback={<PageLoader />}><MapPage /></Suspense>} />
        <Route path="/kitchen" element={<Navigate to="/kitchen/plan" replace />} />
        <Route path="/kitchen/recipes" element={<Suspense fallback={<PageLoader />}><RecipesPage /></Suspense>} />
        <Route path="/kitchen/recipes/:id" element={<Suspense fallback={<PageLoader />}><RecipesPage /></Suspense>} />
        <Route path="/kitchen/plan" element={<Suspense fallback={<PageLoader />}><PlannerPage /></Suspense>} />
        <Route path="/kitchen/shopping" element={<Suspense fallback={<PageLoader />}><ShoppingPage /></Suspense>} />
        <Route path="/kitchen/pantry" element={<Suspense fallback={<PageLoader />}><PantryPage /></Suspense>} />
        <Route path="/kitchen/insights" element={<Suspense fallback={<PageLoader />}><InsightsPage /></Suspense>} />
        <Route path="/finances" element={<Suspense fallback={<PageLoader />}><FinOverview /></Suspense>} />
        <Route path="/finances/transactions" element={<Suspense fallback={<PageLoader />}><FinTransactions /></Suspense>} />
        <Route path="/finances/accounts" element={<Suspense fallback={<PageLoader />}><FinAccounts /></Suspense>} />
        <Route path="/finances/budgets" element={<Suspense fallback={<PageLoader />}><FinBudgets /></Suspense>} />
        <Route path="/finances/savings" element={<Suspense fallback={<PageLoader />}><FinSavings /></Suspense>} />
        <Route path="/finances/recurring" element={<Suspense fallback={<PageLoader />}><FinRecurring /></Suspense>} />
        <Route path="/finances/splits" element={<Suspense fallback={<PageLoader />}><FinSplits /></Suspense>} />
        <Route path="/finances/what-if" element={<Suspense fallback={<PageLoader />}><FinWhatIf /></Suspense>} />
        <Route path="/finances/insights" element={<Suspense fallback={<PageLoader />}><FinInsights /></Suspense>} />
        <Route path="/monthly-reset" element={<MonthlyReset />} />
        <Route path="/memories" element={<MemoryWall />} />
        <Route path="/bucket-list" element={<Navigate to="/future/experiences" replace />} />
        <Route path="/future" element={<Suspense fallback={<PageLoader />}><FutureOverview /></Suspense>} />
        <Route path="/future/experiences" element={<Suspense fallback={<PageLoader />}><FutureExperiences /></Suspense>} />
        <Route path="/future/experiences/:id" element={<Suspense fallback={<PageLoader />}><FutureExperience /></Suspense>} />
        <Route path="/future/letters" element={<Suspense fallback={<PageLoader />}><FutureLetters /></Suspense>} />
        <Route path="/future/letters/:id" element={<Suspense fallback={<PageLoader />}><FutureLetter /></Suspense>} />
        <Route path="/future/rewards" element={<Suspense fallback={<PageLoader />}><FutureRewards /></Suspense>} />
        <Route path="/dream-jar" element={<DreamJar />} />
        <Route path="/badges" element={<Badges />} />
        <Route path="/activity" element={<ActivityPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/our-home" element={<OurHome />} />
        <Route path="/experiences" element={<Experiences />} />
        <Route path="/milestones" element={<Milestones />} />
        <Route path="/wrapped" element={<Wrapped />} />
        <Route path="/soundtrack" element={<S><SoundtrackOverview /></S>} />
        <Route path="/soundtrack/months" element={<S><SongOfMonthPage /></S>} />
        <Route path="/soundtrack/playlist" element={<S><PlaylistPage /></S>} />
        <Route path="/soundtrack/albums" element={<S><AlbumsPage /></S>} />
        <Route path="/soundtrack/remind" element={<S><RemindPage /></S>} />
        <Route path="/soundtrack/diary" element={<S><DiaryPage /></S>} />
        <Route path="/soundtrack/callback" element={<SpotifyCallback />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}

function Problem({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center p-6">
      <div className="max-w-md text-center">
        <h1 className="h-display text-3xl">{title}</h1>
        <p className="mt-3 text-sm text-ink-soft">{body}</p>
        <div className="mt-6">{children}</div>
      </div>
    </div>
  )
}
