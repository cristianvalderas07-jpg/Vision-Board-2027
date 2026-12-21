import { useCallback } from 'react'
import { useData } from './data'
import { useUploads } from './uploads'
import { backend } from '../lib/backend'
import type { Board, Memory, Objective, ObjectiveImage, Theme } from '../lib/types'
import { todayISO } from '../lib/utils'

/** insert/update helpers return null on failure — make that an error so the upload is rolled back */
export function must<T>(r: T | null | undefined): T {
  if (!r) throw new Error('Couldn’t save — check your connection')
  return r
}

/**
 * Goal inspiration images: add one or many, or replace one.
 * Shared by the goal panel, board cards, bingo squares and the moodboard,
 * whether the files come from a button or a drop.
 */
export function useGoalImages() {
  const { db, insert, update, log } = useData()
  const { run } = useUploads()

  const add = useCallback(
    async (o: Objective, files: File[]) => {
      const base = Math.max(0, ...db.objective_images.filter((i) => i.objective_id === o.id).map((i) => i.position))
      const scope = db.boards.find((b) => b.id === o.board_id)?.theme as Theme | undefined
      const r = await run(files, {
        folder: `objectives/${o.id}`,
        label: o.title,
        commit: async (up, _f, i) => must(await insert('objective_images', { objective_id: o.id, path: up.path, width: up.width, height: up.height, position: base + i + 1 })),
      })
      if (r.ok) log('uploaded', 'image', `added ${r.ok > 1 ? `${r.ok} inspiration images` : 'a new inspiration image'} to “${o.title}”`, o.id, scope)
      return r
    },
    [db.objective_images, db.boards, run, insert, log],
  )

  /** The old file is only deleted after the new one is uploaded and saved. */
  const replace = useCallback(
    async (o: Objective, im: ObjectiveImage, file: File) => {
      const old = im.path
      const r = await run([file], {
        folder: `objectives/${o.id}`,
        label: `${o.title} (replaced)`,
        commit: async (up) => {
          await update('objective_images', im.id, { path: up.path, width: up.width, height: up.height })
          if (old) setTimeout(() => backend.removeImages([old]).catch(() => {}), 2000)
        },
      })
      return r
    },
    [run, update],
  )

  return { add, replace }
}

/** Board covers shown on the home page (single image, replace) */
export function useBoardCover() {
  const { update, log } = useData()
  const { run } = useUploads()
  return useCallback(
    (board: Board, file: File) => {
      const old = board.cover_path
      return run([file], {
        folder: `covers/${board.theme}`,
        label: 'Board cover',
        commit: async (up) => {
          await update('boards', board.id, { cover_path: up.path })
          log('cover', 'board', 'changed a board cover photo', board.id, board.theme)
          if (old) if (old) setTimeout(() => backend.removeImages([old]).catch(() => {}), 2000)
        },
      })
    },
    [run, update, log],
  )
}

/** "Us" photo on the home page (single image, replace) */
export function useHomePhoto() {
  const { setting, saveSetting, log } = useData()
  const { run } = useUploads()
  return useCallback(
    (file: File) => {
      const old = setting<string | null>('home_photo', null)
      return run([file], {
        folder: 'home',
        label: 'Our photo',
        commit: async (up) => {
          await saveSetting('home_photo', up.path)
          log('photo', 'home', 'changed our photo on the cover')
          if (old) if (old) setTimeout(() => backend.removeImages([old]).catch(() => {}), 2000)
        },
      })
    },
    [run, setting, saveSetting, log],
  )
}

/** New memories on the Memory Wall, one per photo, in the order they were chosen */
export function useAddMemories() {
  const { insert, log } = useData()
  const { run } = useUploads()
  return useCallback(
    async (files: File[], scope: Theme = 'shared') => {
      const created: Memory[] = []
      const r = await run(files, {
        folder: 'memories',
        label: 'Memory Wall',
        commit: async (up) => {
          created.push(must(await insert('memories', { path: up.path, width: up.width, height: up.height, memory_date: todayISO(), scope, tags: [], in_wrapped: false })))
        },
      })
      if (r.ok) log('added', 'memory', r.ok > 1 ? `added ${r.ok} memories` : 'added a memory', created[0]?.id ?? null, scope)
      return { ...r, created }
    },
    [run, insert, log],
  )
}

/** Swap the photo of an existing memory — caption, date, tags and links stay */
export function useReplaceMemoryPhoto() {
  const { update } = useData()
  const { run } = useUploads()
  return useCallback(
    (m: Memory, file: File) => {
      const old = m.path
      return run([file], {
        folder: 'memories',
        label: 'Memory photo replaced',
        commit: async (up) => {
          await update('memories', m.id, { path: up.path, width: up.width, height: up.height })
          if (old) setTimeout(() => backend.removeImages([old]).catch(() => {}), 2000)
        },
      })
    },
    [run, update],
  )
}

/** For forms that collect image paths (timeline, milestones, dream jar, home items, music covers) */
export function useCollectImages() {
  const { run } = useUploads()
  return useCallback((files: File[], folder: string, onPath: (path: string) => void, label?: string) => run(files, { folder, label, commit: (up) => onPath(up.path) }), [run])
}
