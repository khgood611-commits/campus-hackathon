import { allTasks, me, state } from './store'
import type { Look } from '../game/sprites'

/**
 * 진척도 → 경험치 → 레벨 → 해금.
 *
 * 작업을 완료하면 경험치가 쌓이고, 기피 업무를 맡은 사람은 가산 계수만큼 더 받는다.
 * (역할 배정에서 준 가산점이 여기까지 이어진다)
 */

/** 작업 1시간당 경험치 */
const XP_PER_HOUR = 12

export const xpOf = (memberId: string): number => {
  const m = state.members.find((x) => x.id === memberId)
  if (!m) return 0
  const hours = allTasks()
    .filter((t) => t.ownerId === memberId && t.done)
    .reduce((a, t) => a + t.hours, 0)
  return Math.round(hours * XP_PER_HOUR * (1 + m.bonus))
}

/** 레벨 n → n+1 로 가는 데 필요한 누적 경험치 */
export const xpForLevel = (level: number): number => 60 * level * level

export const levelOf = (xp: number): number => {
  let lv = 1
  while (xp >= xpForLevel(lv)) lv++
  return lv
}

export interface LevelInfo {
  level: number
  xp: number
  /** 현재 레벨 구간에서의 진행도 0~1 */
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
  kind: 'look' | 'feature' | 'decor'
}

export const UNLOCKS: Unlock[] = [
  { level: 2, key: 'hair', label: '머리 색 바꾸기', kind: 'look' },
  { level: 3, key: 'shirt', label: '옷 색 바꾸기', kind: 'look' },
  { level: 4, key: 'hat', label: '모자', kind: 'look' },
  { level: 5, key: 'gallery', label: '기록관 트로피 진열', kind: 'feature' },
  { level: 6, key: 'decor', label: '내 방 꾸미기', kind: 'decor' },
  { level: 8, key: 'emote', label: '말풍선 이모트', kind: 'feature' },
]

export const unlocked = (key: string): boolean => {
  const u = UNLOCKS.find((x) => x.key === key)
  if (!u) return false
  return levelInfo(me().id).level >= u.level
}

export const nextUnlock = (): Unlock | null => {
  const lv = levelInfo(me().id).level
  return UNLOCKS.find((u) => u.level > lv) ?? null
}

/* ---------------- 커스터마이징 ---------------- */

export const myLook: Look = {
  skin: '#f2cfa8',
  hair: '#3b2b22',
  shirt: '#4e8ef0',
  pants: '#3a4668',
}

export const HAIR_COLORS = ['#3b2b22', '#8a4b2a', '#d9a62c', '#c0455f', '#4a5a8a', '#e8e3d8']
export const SHIRT_COLORS = ['#4e8ef0', '#63b24a', '#e46a9d', '#f6c93e', '#9472c4', '#e8e3d8']
export const HAT_COLORS = ['#b5503c', '#4e7fb5', '#63b24a', '#f6c93e']

/* ---------------- 트로피 ---------------- */

export interface Trophy {
  id: string
  title: string
  /** 프로젝트 인원 */
  members: number
  at: number
}

/** 트로피를 받으려면 이 인원 이상이 참여한 프로젝트여야 한다 */
export const TROPHY_MIN_MEMBERS = 3

export const trophies: Trophy[] = [
  { id: 'tr1', title: '첫 팀플 완주', members: 4, at: Date.now() - 1000 * 60 * 60 * 24 * 40 },
]

/** 지금 프로젝트가 트로피 조건을 만족하는지 */
export const trophyEligible = (): { ok: boolean; reason: string } => {
  const tasks = allTasks()
  const done = tasks.filter((t) => t.done).length
  if (state.members.length < TROPHY_MIN_MEMBERS)
    return { ok: false, reason: `${TROPHY_MIN_MEMBERS}명 이상 참여한 프로젝트만 트로피를 받아요` }
  if (done < tasks.length) return { ok: false, reason: `작업 ${tasks.length - done}건이 남았어요` }
  return { ok: true, reason: '조건 충족 — 프로젝트를 마치면 트로피가 기록관에 올라갑니다' }
}

export const claimTrophy = () => {
  const { ok } = trophyEligible()
  if (!ok) return false
  trophies.push({
    id: `tr${Date.now()}`,
    title: state.project.name,
    members: state.members.length,
    at: Date.now(),
  })
  return true
}
