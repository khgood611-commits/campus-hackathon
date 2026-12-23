import { BODY_COLORS, DEFAULT_CAT, FUR_COLORS, HAT_COLORS, SCARF_COLORS, type CatLook } from '../game/char'
import { allTasks, me, state } from './store'

export { BODY_COLORS, FUR_COLORS, HAT_COLORS, SCARF_COLORS }

/**
 * 진척도 → 경험치 → 레벨 → 해금.
 *
 * 세부 작업을 완료하면 경험치가 쌓인다. 기피 업무를 떠안은 사람은
 * 역할 배정에서 받은 가산 계수만큼 경험치도 더 받는다.
 */

const XP_PER_HOUR = 12

export const xpOf = (memberId: string): number => {
  const m = state.members.find((x) => x.id === memberId)
  if (!m) return 0
  const hours = allTasks()
    .filter((t) => t.ownerId === memberId && t.done)
    .reduce((a, t) => a + t.hours, 0)
  return Math.round(hours * XP_PER_HOUR * (1 + m.bonus))
}

export const xpForLevel = (level: number): number => 60 * level * level

export const levelOf = (xp: number): number => {
  let lv = 1
  while (xp >= xpForLevel(lv)) lv++
  return lv
}

export interface LevelInfo {
  level: number
  xp: number
  ratio: number
  into: number
  need: number
}

export const levelInfo = (memberId: string): LevelInfo => {
  const xp = xpOf(memberId)
  const level = levelOf(xp)
  const base = level === 1 ? 0 : xpForLevel(level - 1)
  const next = xpForLevel(level)
  return { level, xp, into: xp - base, need: next - base, ratio: (xp - base) / (next - base) }
}

/* ---------------- 해금 ---------------- */

export interface Unlock {
  level: number
  key: string
  label: string
}

export const UNLOCKS: Unlock[] = [
  { level: 2, key: 'fur', label: '털 색 바꾸기' },
  { level: 3, key: 'body', label: '옷 색 바꾸기' },
  { level: 4, key: 'scarf', label: '목도리 색' },
  { level: 5, key: 'hat', label: '모자' },
  { level: 6, key: 'gallery', label: '기록관 트로피 진열' },
  { level: 8, key: 'emote', label: '말풍선 이모트' },
]

export const unlocked = (key: string): boolean => {
  const u = UNLOCKS.find((x) => x.key === key)
  return !!u && levelInfo(me().id).level >= u.level
}

export const nextUnlock = (): Unlock | null => {
  const lv = levelInfo(me().id).level
  return UNLOCKS.find((u) => u.level > lv) ?? null
}

/* ---------------- 캐릭터 외형 ---------------- */

export const myCat: CatLook = { ...DEFAULT_CAT }

/** 팀원 고양이 — 역할 색을 옷에 입힌다 */
export const npcCat = (color: string, i: number): CatLook => ({
  ...DEFAULT_CAT,
  fur: FUR_COLORS[(i + 1) % FUR_COLORS.length],
  body: color,
  bodyLight: color,
  scarf: SCARF_COLORS[i % SCARF_COLORS.length],
})

/* ---------------- 트로피 ---------------- */

export interface Trophy {
  id: string
  title: string
  members: number
  at: number
}

export const TROPHY_MIN_MEMBERS = 3

export const trophies: Trophy[] = [
  { id: 'tr1', title: '첫 팀플 완주', members: 4, at: Date.now() - 1000 * 60 * 60 * 24 * 40 },
]

export const trophyEligible = (): { ok: boolean; reason: string } => {
  const tasks = allTasks()
  const done = tasks.filter((t) => t.done).length
  if (state.members.length < TROPHY_MIN_MEMBERS)
    return { ok: false, reason: `${TROPHY_MIN_MEMBERS}명 이상 참여한 프로젝트만 트로피를 받아요` }
  if (done < tasks.length) return { ok: false, reason: `세부 작업 ${tasks.length - done}건이 남았어요` }
  return { ok: true, reason: '조건을 채웠어요 — 트로피를 받아 기록관에 올릴 수 있어요' }
}

export const claimTrophy = (): boolean => {
  if (!trophyEligible().ok) return false
  trophies.push({
    id: `tr${Date.now()}`,
    title: state.project.name,
    members: state.members.length,
    at: Date.now(),
  })
  save()
  return true
}

/* ---------------- 저장 ---------------- */

const KEY = 'teamfit-spring'

/** 체크한 작업 · 외형 · 트로피를 브라우저에 남겨둔다 (서버가 아직 없다) */
export const save = () => {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        done: allTasks().map((t) => [t.id, t.done]),
        look: myCat,
        trophies,
      }),
    )
  } catch {
    /* 사생활 보호 모드 등에서 실패할 수 있다 — 저장은 부가 기능이라 무시한다 */
  }
}

export const load = () => {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return
    const d = JSON.parse(raw) as {
      done?: [string, boolean][]
      look?: CatLook
      trophies?: Trophy[]
    }
    if (d.done) {
      const byId = new Map(d.done)
      for (const t of allTasks()) if (byId.has(t.id)) t.done = !!byId.get(t.id)
    }
    if (d.look) Object.assign(myCat, d.look)
    if (d.trophies) {
      trophies.length = 0
      trophies.push(...d.trophies)
    }
  } catch {
    /* 저장된 값이 깨졌으면 그냥 기본값으로 시작한다 */
  }
}
