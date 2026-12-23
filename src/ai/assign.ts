import { ROLES, roleMeta } from '../state/roles'
import type { Member, RoleKey } from '../state/types'

/**
 * 역할 추천 점수 모델 (룰 기반 스텁).
 *
 * 나중에 LLM으로 교체할 자리이지만, 해커톤 데모에서는 "왜 이렇게 배정됐는지"를
 * 바로 설명할 수 있어야 해서 가중합으로 계산한다.
 *
 *   점수 = 역량*0.45 + 선호*0.35 + 가용시간 보정*0.20 - 기피 페널티
 *
 * 핵심은 '잘하는 사람에게 몰아주기'가 아니라는 점이다.
 *  - 기피 업무(PPT, 발표)는 한 명이 떠안지 않도록 잘게 쪼개 공동 분담시키고
 *  - 떠안은 사람에게는 기여도 가산점을 줘서 손해 보지 않게 한다.
 */

export interface Suggestion {
  memberId: string
  role: RoleKey
  score: number
  /** 기여도 가산 계수 (0.3 = 기여도 30% 가산) */
  bonus: number
  reasons: string[]
  /** 함께 나눠 맡는 기피 업무 */
  shared: RoleKey[]
}

const W_SKILL = 0.45
const W_TASTE = 0.35
const W_TIME = 0.2
const AVOID_PENALTY = 1.6

/** 주당 가용 시간을 0~5 스케일로 환산 */
const timeScore = (hours: number) => Math.min(5, hours / 4)

export const fitScore = (m: Member, role: RoleKey): number => {
  const base =
    m.skill[role] * W_SKILL + m.taste[role] * W_TASTE + timeScore(m.hours) * W_TIME
  const penalty = m.avoid.includes(role) ? AVOID_PENALTY : 0
  return Math.max(0, base - penalty)
}

const reasonFor = (m: Member, role: RoleKey): string[] => {
  const meta = roleMeta(role)
  const out: string[] = []
  if (m.skill[role] >= 4) out.push(`${meta.label} 역량을 ${m.skill[role]}/5로 평가했어요`)
  else if (m.skill[role] <= 2) out.push(`${meta.label} 경험은 적지만 팀 전체 조합에서 이 자리가 비어 있었어요`)
  if (m.taste[role] >= 4) out.push('본인이 하고 싶다고 한 역할이에요')
  if (m.hours >= 16) out.push(`주 ${m.hours}시간을 낼 수 있어 분량이 큰 역할을 맡겼어요`)
  if (m.hours <= 10) out.push(`주 ${m.hours}시간이라 작업량을 적게 잡았어요`)
  if (m.avoid.includes(role)) out.push('기피한 역할이지만 대신할 사람이 없어 가산점과 함께 배정했어요')
  if (out.length === 0) out.push('역량과 선호도가 팀 내에서 가장 균형 있게 맞았어요')
  return out
}

/**
 * 탐욕적 최대 점수 매칭. 팀원 수가 적으면 (역할 수 > 인원) 남는 역할은
 * `shared`로 흘려보내 공동 분담한다.
 */
export const runAssignment = (members: Member[]): Suggestion[] => {
  const pairs: { m: Member; role: RoleKey; score: number }[] = []
  for (const m of members)
    for (const r of ROLES) pairs.push({ m, role: r.key, score: fitScore(m, r.key) })
  pairs.sort((a, b) => b.score - a.score)

  const takenMember = new Set<string>()
  const takenRole = new Set<RoleKey>()
  const result = new Map<string, Suggestion>()

  for (const p of pairs) {
    if (takenMember.has(p.m.id) || takenRole.has(p.role)) continue
    takenMember.add(p.m.id)
    takenRole.add(p.role)
    result.set(p.m.id, {
      memberId: p.m.id,
      role: p.role,
      score: Number(p.score.toFixed(2)),
      bonus: roleMeta(p.role).dreaded ? 0.3 : 0,
      reasons: reasonFor(p.m, p.role),
      shared: [],
    })
  }

  // 아무 역할도 못 받은 사람 (인원 > 역할 수) 은 가장 잘 맞는 역할의 보조로
  for (const m of members) {
    if (result.has(m.id)) continue
    const best = ROLES.map((r) => ({ r: r.key, s: fitScore(m, r.key) })).sort((a, b) => b.s - a.s)[0]
    result.set(m.id, {
      memberId: m.id,
      role: best.r,
      score: Number(best.s.toFixed(2)),
      bonus: 0,
      reasons: ['같은 역할을 한 명 더 붙여 분량을 나눴어요'],
      shared: [],
    })
  }

  // 아무도 못 맡은 기피 업무는 전원이 조금씩 나눠 맡는다
  const orphanDreaded = ROLES.filter((r) => r.dreaded && !takenRole.has(r.key)).map((r) => r.key)
  if (orphanDreaded.length) {
    for (const s of result.values()) {
      s.shared = orphanDreaded
      s.bonus += 0.1 * orphanDreaded.length
      s.reasons.push(
        `${orphanDreaded.map((r) => roleMeta(r).label).join(' · ')}는 아무도 원하지 않아 전원이 나눠 맡고, 모두에게 기여도 가산점을 줬어요`,
      )
    }
  }

  return members.map((m) => result.get(m.id)!)
}

/** 추천 결과를 멤버 객체에 반영 */
export const applyAssignment = (members: Member[], suggestions: Suggestion[]) => {
  for (const s of suggestions) {
    const m = members.find((x) => x.id === s.memberId)
    if (!m) continue
    m.role = s.role
    m.bonus = Number(s.bonus.toFixed(2))
  }
}

/**
 * 동적 재분배 제안. 남은 작업 시간이 팀 평균보다 많이 몰린 사람에게서
 * 가장 여유 있는 사람에게 작업 하나를 옮기자고 제안한다.
 */
export interface Rebalance {
  fromId: string
  toId: string
  taskId: string
  taskTitle: string
  reason: string
}

export const suggestRebalance = (
  members: Member[],
  remaining: { taskId: string; title: string; ownerId?: string; hours: number }[],
): Rebalance | null => {
  const load = new Map<string, number>(members.map((m) => [m.id, 0]))
  for (const t of remaining) if (t.ownerId) load.set(t.ownerId, (load.get(t.ownerId) ?? 0) + t.hours)

  const ranked = [...load.entries()].sort((a, b) => b[1] - a[1])
  if (ranked.length < 2) return null
  const [heavyId, heavy] = ranked[0]
  const [lightId, light] = ranked[ranked.length - 1]
  if (heavy - light < 4) return null

  const movable = remaining
    .filter((t) => t.ownerId === heavyId)
    .sort((a, b) => a.hours - b.hours)[0]
  if (!movable) return null

  const from = members.find((m) => m.id === heavyId)
  const to = members.find((m) => m.id === lightId)
  return {
    fromId: heavyId,
    toId: lightId,
    taskId: movable.taskId,
    taskTitle: movable.title,
    reason: `${from?.name}님에게 남은 작업이 ${heavy}시간, ${to?.name}님은 ${light}시간이라 한 건 옮기는 걸 추천해요`,
  }
}
