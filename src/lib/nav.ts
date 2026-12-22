import type { LucideIcon } from 'lucide-react'
import {
  CalendarRange, CalendarDays, MapPinned, BookOpen, CalendarCheck, ShoppingCart, Archive, BarChart3, LayoutDashboard, ArrowLeftRight, Landmark, PieChart, PiggyBank, Users, FlaskConical, Images, Sparkles, NotebookPen, Award, Activity, Settings, DoorOpen, BookHeart, Repeat, Gift, Disc3, Compass, Mail, Telescope,
} from 'lucide-react'
import type { Theme } from './types'

/**
 * OURS navigation map — the single source of truth for the top bar, the area sub-nav and the
 * mobile Explore sheet. Every existing route appears exactly once.
 *
 * Future areas (Our Fitness) are listed in FUTURE_AREAS but are NOT shown
 * anywhere until they have real pages: to launch one, give it items and move it into AREAS.
 */
export interface NavItem {
  to: string
  label: string
  /** one short line shown in menus */
  desc: string
  icon?: LucideIcon
  /** board items take their label/illustration from the board itself */
  board?: Theme
}

export interface NavArea {
  id: 'vision' | 'life' | 'kitchen' | 'fitness' | 'finances' | 'future'
  label: string
  /** shown under the area name in menus */
  blurb: string
  items: NavItem[]
}

export const AREAS: NavArea[] = [
  {
    id: 'vision',
    label: 'Our Vision',
    blurb: 'Goals, boards and how the year is going',
    items: [
      { to: '/vision/blue', label: 'Cristian', desc: 'Cristian’s board', board: 'blue' },
      { to: '/vision/green', label: 'Paige', desc: 'Paige’s board', board: 'green' },
      { to: '/vision/shared', label: 'Ours', desc: 'The board we share', board: 'shared' },
      { to: '/monthly-reset', label: 'Monthly Reset', desc: 'Look back, plan the next month', icon: NotebookPen },
      { to: '/memories', label: 'Memory Wall', desc: 'Photos and little moments', icon: Images },
      { to: '/dream-jar', label: 'Dream Jar', desc: 'Wishes to pull out someday', icon: Sparkles },
      { to: '/badges', label: 'Badges', desc: 'What we’ve unlocked', icon: Award },
      { to: '/wrapped', label: 'Our 2027 · Wrapped', desc: 'The year in a story', icon: Gift },
    ],
  },
  {
    id: 'life',
    label: 'Our Life',
    blurb: 'What we live, listen to and celebrate',
    items: [
      { to: '/calendar', label: 'Our Calendar', desc: 'Dates, plans, gym, trips — all in one', icon: CalendarDays },
      { to: '/map', label: 'Our Map', desc: 'Places to go, places we loved', icon: MapPinned },
      { to: '/timeline', label: 'Timeline', desc: 'Milestones through the year', icon: CalendarRange },
      { to: '/soundtrack', label: 'Our Soundtrack', desc: 'Songs of the month and playlists', icon: Disc3 },
      { to: '/experiences', label: 'Shared Experiences', desc: 'Things we do again and again', icon: Repeat },
      { to: '/milestones', label: 'Our Milestones', desc: 'Firsts and big moments', icon: BookHeart },
    ],
  },
  {
    id: 'kitchen',
    label: 'Our Kitchen',
    blurb: 'What we cook, buy and keep at home',
    items: [
      { to: '/kitchen/recipes', label: 'Our Recipes', desc: 'Everything we like to cook', icon: BookOpen },
      { to: '/kitchen/plan', label: 'Meal Planner', desc: 'What we’re eating this week', icon: CalendarCheck },
      { to: '/kitchen/shopping', label: 'Shopping List', desc: 'Made from the plan, minus the pantry', icon: ShoppingCart },
      { to: '/kitchen/pantry', label: 'Our Pantry', desc: 'What we have at home', icon: Archive },
      { to: '/kitchen/insights', label: 'Insights', desc: 'Nutrition, costs and habits', icon: BarChart3 },
    ],
  },
  {
    id: 'finances',
    label: 'Our Finances',
    blurb: 'Personal and shared money, clearly apart',
    items: [
      { to: '/finances', label: 'Overview', desc: 'Where we stand this month', icon: LayoutDashboard },
      { to: '/finances/transactions', label: 'Transactions', desc: 'Income, expenses and transfers', icon: ArrowLeftRight },
      { to: '/finances/accounts', label: 'Accounts', desc: 'Balances, worked out from movements', icon: Landmark },
      { to: '/finances/budgets', label: 'Budgets', desc: 'Limits and how they’re going', icon: PieChart },
      { to: '/finances/savings', label: 'Savings', desc: 'Goals and contributions', icon: PiggyBank },
      { to: '/finances/recurring', label: 'Recurring', desc: 'Bills, subscriptions, salary', icon: Repeat },
      { to: '/finances/splits', label: 'Splits', desc: 'Who owes what', icon: Users },
      { to: '/finances/what-if', label: 'What If', desc: 'Try out a plan', icon: FlaskConical },
      { to: '/finances/insights', label: 'Insights', desc: 'Monthly and yearly reports', icon: BarChart3 },
    ],
  },
  {
    id: 'future',
    label: 'Our Future',
    blurb: 'Where we’re heading together',
    items: [
      { to: '/future', label: 'Overview', desc: 'What we’re looking forward to', icon: Telescope },
      { to: '/future/experiences', label: 'Experiences', desc: 'From an idea to having lived it', icon: Compass },
      { to: '/future/letters', label: 'Future Letters', desc: 'Written today, opened later', icon: Mail },
      { to: '/future/rewards', label: 'Rewards', desc: 'Something to look forward to', icon: Gift },
      { to: '/our-home', label: 'Our First Home', desc: 'Savings, wishlist and plans', icon: DoorOpen },
    ],
  },
]

/** Planned areas — kept out of the UI until they exist (no empty pages). */
export const FUTURE_AREAS: Pick<NavArea, 'id' | 'label'>[] = [
  { id: 'fitness', label: 'Our Fitness' },
]

export const ACCOUNT: NavItem[] = [
  { to: '/settings', label: 'Settings', desc: 'Names, appearance, backups', icon: Settings },
  { to: '/activity', label: 'Activity', desc: 'Who changed what, and when', icon: Activity },
]


const matches = (path: string, to: string) => path === to || path.startsWith(to + '/')

/** The area that owns the current route (null for Home and account pages). */
export function areaFor(path: string): NavArea | null {
  return AREAS.find((a) => a.items.some((i) => matches(path, i.to))) ?? null
}

export function isActive(path: string, to: string) {
  // an item whose path is the start of a sibling's (e.g. /finances vs /finances/budgets) is active only on itself
  const parentOfSibling = AREAS.some((a) => a.items.some((i) => i.to === to) && a.items.some((i) => i.to !== to && i.to.startsWith(to + '/')))
  return parentOfSibling ? path === to : matches(path, to)
}
