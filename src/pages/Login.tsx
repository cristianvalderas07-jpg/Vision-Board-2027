import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { backend, isDemo } from '../lib/backend'
import { Football, Dragonfly, Sunflower, Ticket, Sprig } from '../components/Illustrations'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      await backend.signIn(email.trim(), password)
    } catch (e: any) {
      setErr(e?.message ?? 'Could not sign in')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-theme="home" className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-paper px-5 py-10">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <Sprig className="pointer-events-none absolute -left-4 bottom-0 h-72 text-forest/30 md:left-10 md:h-96" />
      <div className="pointer-events-none absolute right-6 top-10 rotate-6 text-navy/70 md:right-24 md:top-20">
        <Ticket size={130} />
      </div>
      <div className="pointer-events-none absolute bottom-16 right-8 text-forest/60 md:right-40">
        <Dragonfly size={56} />
      </div>

      <div className="relative w-full max-w-sm animate-rise">
        <div className="mb-8 text-center">
          <div className="eyebrow mb-3">A private journal for two</div>
          <h1 className="h-display text-5xl leading-[.95]">
            Vision Board
            <span className="mt-1 block font-serif text-[72px] italic text-stamp">2027</span>
          </h1>
          <p className="hand mt-3 text-2xl text-ink-soft">Dream it. Plan it. Live it.</p>
        </div>

        {isDemo ? (
          <div className="card-paper rounded-sm p-6">
            <p className="text-sm text-ink-soft">
              Supabase isn’t connected yet, so this is a <b className="text-ink">demo</b> saved only in this browser. Pick who you are to look around:
            </p>
            <div className="mt-5 grid gap-3">
              <button className="btn bg-[#14254A] text-white" onClick={() => backend.signIn('blue', '')}>
                <Football size={18} /> Open as Cristian (blue)
              </button>
              <button className="btn bg-[#2F5A3C] text-white" onClick={() => backend.signIn('green', '')}>
                <Sunflower size={18} /> Open as Paige (green)
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="card-paper rounded-sm p-6">
            <label className="label" htmlFor="email">
              E-mail
            </label>
            <input id="email" className="field" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <label className="label mt-4" htmlFor="pw">
              Password
            </label>
            <input id="pw" className="field" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            {err && <p className="mt-3 text-sm text-burgundy">{err}</p>}
            <button className="btn-primary mt-6 w-full" disabled={busy}>
              {busy && <Loader2 size={16} className="animate-spin" />} Open our board
            </button>
            <p className="mt-4 text-center text-xs text-ink-soft">Only the two of us can sign in.</p>
          </form>
        )}
      </div>
    </div>
  )
}
