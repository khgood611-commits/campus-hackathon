/** 역할 카테고리. AI 역할 분담과 설문 문항이 모두 이 키를 공유한다. */
export type RoleKey =
  | 'planning'   // 기획/리서치
  | 'design'     // 디자인/UI
  | 'frontend'   // 프론트엔드
  | 'backend'    // 백엔드/데이터
  | 'deck'       // PPT/문서
  | 'present'    // 발표
  | 'pm'         // 일정/커뮤니케이션

export interface RoleMeta {
  key: RoleKey
  label: string
  emoji: string
  /** 모두가 기피하는 업무인지. 배정될 때 기여도 가산점이 붙는다. */
  dreaded: boolean
  color: string
}

export interface Member {
  id: string
  name: string
  avatarColor: string
  /** 역할별 자신감 0~5 (설문 결과) */
  skill: Record<RoleKey, number>
  /** 역할별 선호도 0~5 (하고 싶은 정도) */
  taste: Record<RoleKey, number>
  /** 주당 가용 시간 */
  hours: number
  /** 절대 하기 싫은 역할들 */
  avoid: RoleKey[]
  strengths: string
  weaknesses: string
  /** 배정 결과 */
  role?: RoleKey
  /** 기피 업무를 떠안아서 받은 가산점 */
  bonus: number
  /** 작업실 안에서의 상태 메시지 */
  status: string
  /** 나 자신인지 */
  isMe?: boolean
}

export interface Task {
  id: string
  title: string
  done: boolean
  /** 담당자 id */
  ownerId?: string
  hours: number
}

export interface SubTopic {
  id: string
  title: string
  role: RoleKey
  tasks: Task[]
}

export interface Topic {
  id: string
  title: string
  subs: SubTopic[]
}

export interface ChatMessage {
  id: string
  authorId: string
  text: string
  at: number
}

export interface Deliverable {
  id: string
  name: string
  byId: string
  size: string
  at: number
}

export interface Project {
  name: string
  goal: string
  inviteCode: string
  /** 프로젝트를 만들 때 고른 공간 (건물 안에서 보인다). ROOMS 의 인덱스 */
  room: number
  /** 마감일 (ISO) */
  dueAt: string
  topics: Topic[]
}

export type Screen = 'landing' | 'survey' | 'assign' | 'workspace'

export interface AppState {
  screen: Screen
  project: Project
  members: Member[]
  chat: ChatMessage[]
  files: Deliverable[]
  /** 사이드바 열림 (모바일) */
  panel: 'tasks' | 'team' | 'chat' | null
}
