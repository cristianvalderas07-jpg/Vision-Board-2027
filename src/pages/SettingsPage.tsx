import { useState } from 'react'
import { Plus, Trash2, LogOut, Share, SquarePlus, RotateCcw } from 'lucide-react'
import { useData } from '../store/data'
import { useToast } from '../store/toast'
import { PageHeader } from '../components/PageHeader'
import { AutoText, useConfirm } from '../components/ui'
import { backend, isDemo, resetDemo } from '../lib/backend'
import type { Theme } from '../lib/types'
import { cx } from '../lib/utils'

export default function SettingsPage() {
  const { me, update, live, boardLabel } = useData()
  const toast = useToast()
  const [pw, setPw] = useState('')
  const [tab, setTab] = useState<Theme>('shared')
  return (
    <div data-theme="home" className="relative min-h-[100dvh]">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <PageHeader eyebrow="Make it yours" title="Settings" />
      <div className="relative mx-auto max-w-3xl space-y-6 px-5 md:px-8">
        <Section title="You">
          <label className="label">Your name</label>
          {me && <AutoText value={me.display_name} onSave={(v) => v.trim() && update('profiles', me.id, { display_name: v.trim() })} />}
          <p className="mt-2 text-xs text-ink-soft">
            Signed in as {me?.email} · <span className={live ? 'text-[#4E8A4A]' : ''}>{live ? 'live sync on' : 'reconnecting…'}</span>
          </p>
          {!isDemo && (
            <form
              className="mt-4 flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault()
                if (pw.length < 8) return toast.show('Use at least 8 characters', { tone: 'error' })
                try {
                  await backend.updatePassword(pw)
                  setPw('')
                  toast.show('Password updated')
                } catch (err: any) {
                  toast.show(err?.message ?? 'Could not update password', { tone: 'error' })
                }
              }}
            >
              <input type="password" autoComplete="new-password" className="field" placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} />
              <button className="btn-ghost shrink-0">Change</button>
            </form>
          )}
        </Section>

        <Section title="Categories">
          <div className="mb-4 flex flex-wrap gap-1.5">
            {(['blue', 'green', 'shared'] as Theme[]).map((t) => (
              <button key={t} className={cx('chip', tab === t && 'chip-on')} onClick={() => setTab(t)}>
                {boardLabel(t)}
              </button>
            ))}
          </div>
          <Categories theme={tab} />
        </Section>

        <Section title="Add to your iPhone home screen">
          <ol className="space-y-2 text-sm text-ink-soft">
            <li className="flex items-center gap-2">
              <b className="text-ink">1.</b> Open this site in Safari
            </li>
            <li className="flex items-center gap-2">
              <b className="text-ink">2.</b> Tap <Share size={16} className="text-ink" /> Share
            </li>
            <li className="flex items-center gap-2">
              <b className="text-ink">3.</b> Choose <SquarePlus size={16} className="text-ink" /> Add to Home Screen
            </li>
          </ol>
          <p className="mt-2 text-xs text-ink-soft">It opens full-screen like an app, with its own icon.</p>
        </Section>

        <Section title="Session">
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost" onClick={() => backend.signOut()}>
              <LogOut size={16} /> Sign out
            </button>
            {isDemo && (
              <button
                className="btn-ghost"
                onClick={() => {
                  resetDemo()
                  location.reload()
                }}
              >
                <RotateCcw size={16} /> Reset demo data
              </button>
            )}
          </div>
        </Section>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card-paper rounded-sm p-5 md:p-7">
      <h2 className="h-display mb-4 text-2xl">{title}</h2>
      {children}
    </section>
  )
}

function Categories({ theme }: { theme: Theme }) {
  const { db, board, insert, update, removeWithUndo } = useData()
  const confirm = useConfirm()
  const [name, setName] = useState('')
  const b = board(theme)
  if (!b) return null
  const cats = db.categories.filter((c) => c.board_id === b.id).sort((a, c) => a.position - c.position)
  return (
    <div>
      <ul className="space-y-1.5">
        {cats.map((c) => {
          const used = db.objectives.filter((o) => o.category_id === c.id).length
          return (
            <li key={c.id} className="flex items-center gap-2">
              <AutoText value={c.name} onSave={(v) => v.trim() && update('categories', c.id, { name: v.trim() })} className="field py-2" ariaLabel="Category name" />
              <span className="w-14 shrink-0 text-right text-xs text-ink-soft">{used} goal{used === 1 ? '' : 's'}</span>
              <button
                className="btn-icon shrink-0 hover:text-burgundy"
                aria-label={`Delete ${c.name}`}
                onClick={async () =>
                  (await confirm({ title: `Delete “${c.name}”?`, body: used ? `${used} goal${used === 1 ? '' : 's'} will keep existing without a category.` : undefined, confirm: 'Delete', danger: true })) &&
                  removeWithUndo('categories', c, { label: 'Category' })
                }
              >
                <Trash2 size={16} />
              </button>
            </li>
          )
        })}
      </ul>
      <form
        className="mt-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault()
          const n = name.trim()
          if (!n || cats.some((c) => c.name.toLowerCase() === n.toLowerCase())) return
          await insert('categories', { board_id: b.id, name: n, position: (cats.at(-1)?.position ?? 0) + 1 })
          setName('')
        }}
      >
        <input className="field" placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn-primary shrink-0" aria-label="Add category">
          <Plus size={16} />
        </button>
      </form>
    </div>
  )
}
