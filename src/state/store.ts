import type { AppState, Member, RoleKey, Screen, Task, Topic } from './types'
import { mockMembers, mockProject } from './mock'

type Listener = (s: AppState) => void

const listeners = new Set<Listener>()

export const state: AppState = {
  screen: 'landing',
  project: mockProject(),
  members: mockMembers(),
  chat: [
    { id: 'c1', authorId: 'm2', text: '작업실 들어왔어요. 저는 먼저 레퍼런스부터 모을게요', at: Date.now() - 1000 * 60 * 12 },
    { id: 'c2', authorId: 'm3', text: '결과물은 자료실에 올려두면 각자 받아가는 걸로 🙆', at: Date.now() - 1000 * 60 * 6 },
  ],
  files: [
    { id: 'f1', name: '레퍼런스_모음.pdf', byId: 'm2', size: '2.4MB', at: Date.now() - 1000 * 60 * 40 },
  ],
  panel: 'tasks',
}

export const subscribe = (fn: Listener) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export const emit = () => listeners.forEach((fn) => fn(state))

/* ---------------- 조회 헬퍼 ---------------- */

export const me = (): Member => state.members.find((m) => m.isMe) ?? state.members[0]

export const memberById = (id: string) => state.members.find((m) => m.id === id)

export const allTasks = (): Task[] =>
  state.project.topics.flatMap((t) => t.subs.flatMap((s) => s.tasks))

/** 전체 진척도 0~1 (작업 시간 가중) */
export const overallProgress = (): number => {
  const tasks = allTasks()
  const total = tasks.reduce((a, t) => a + t.hours, 0)
  if (!total) return 0
  return tasks.filter((t) => t.done).reduce((a, t) => a + t.hours, 0) / total
}

export const subProgress = (subId: string): number => {
  const sub = state.project.topics.flatMap((t) => t.subs).find((s) => s.id === subId)
  if (!sub || sub.tasks.length === 0) return 0
  return sub.tasks.filter((t) => t.done).length / sub.tasks.length
}

/** 팀원별 진척도 — 본인에게 배정된 작업 기준 */
export const memberProgress = (id: string): { done: number; total: number } => {
  const mine = allTasks().filter((t) => t.ownerId === id)
  return { done: mine.filter((t) => t.done).length, total: mine.length }
}

/**
 * 기여도 점수. 완료한 작업 시간에 기피 업무 가산점을 곱해준다.
 * "하기 싫은 일을 맡은 사람이 손해 보지 않게" 하는 게 목적.
 */
export const contribution = (id: string): number => {
  const m = memberById(id)
  if (!m) return 0
  const hours = allTasks()
    .filter((t) => t.ownerId === id && t.done)
    .reduce((a, t) => a + t.hours, 0)
  return Math.round(hours * (1 + m.bonus))
}

export const daysLeft = (): number => {
  const diff = new Date(state.project.dueAt).getTime() - Date.now()
  return Math.ceil(diff / (1000 * 60 * 60 * 24))
}

/* ---------------- 변경 액션 ---------------- */

export const go = (screen: Screen) => {
  state.screen = screen
  emit()
}

export const toggleTask = (taskId: string) => {
  const t = allTasks().find((x) => x.id === taskId)
  if (!t) return
  t.done = !t.done
  emit()
}

export const addTask = (subId: string, title: string) => {
  const sub = state.project.topics.flatMap((t) => t.subs).find((s) => s.id === subId)
  if (!sub || !title.trim()) return
  const owner = state.members.find((m) => m.role === sub.role)
  sub.tasks.push({ id: `t${Math.random().toString(36).slice(2, 8)}`, title: title.trim(), done: false, hours: 2, ownerId: owner?.id })
  emit()
}

export const removeTask = (taskId: string) => {
  for (const topic of state.project.topics)
    for (const sub of topic.subs) {
      const i = sub.tasks.findIndex((t) => t.id === taskId)
      if (i >= 0) {
        sub.tasks.splice(i, 1)
        emit()
        return
      }
    }
}

export const addSubTopic = (topicId: string, title: string, role: RoleKey) => {
  const topic = state.project.topics.find((t) => t.id === topicId)
  if (!topic || !title.trim()) return
  topic.subs.push({ id: `s${Math.random().toString(36).slice(2, 8)}`, title: title.trim(), role, tasks: [] })
  emit()
}

export const addTopic = (title: string) => {
  if (!title.trim()) return
  const topic: Topic = { id: `g${Math.random().toString(36).slice(2, 8)}`, title: title.trim(), subs: [] }
  state.project.topics.push(topic)
  emit()
}

export const say = (text: string) => {
  if (!text.trim()) return
  state.chat.push({ id: `c${Date.now()}`, authorId: me().id, text: text.trim(), at: Date.now() })
  emit()
}

export const setStatus = (text: string) => {
  me().status = text
  emit()
}

export const setPanel = (p: AppState['panel']) => {
  state.panel = state.panel === p ? null : p
  emit()
}

/** 두 팀원의 역할을 맞바꾼다 (역할 합의 단계에서 사용) */
export const swapRoles = (aId: string, bId: string) => {
  const a = memberById(aId)
  const b = memberById(bId)
  if (!a || !b) return
  const tmp = a.role
  a.role = b.role
  b.role = tmp
  reassignOwners()
  emit()
}

/** 소주제 담당 역할에 맞춰 작업 담당자를 다시 붙인다 */
export const reassignOwners = () => {
  for (const topic of state.project.topics)
    for (const sub of topic.subs) {
      const owner = state.members.find((m) => m.role === sub.role)
      for (const t of sub.tasks) t.ownerId = owner?.id
    }
}
