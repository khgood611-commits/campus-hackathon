import type { Member, Project, RoleKey } from './types'
import { emptyScore } from './roles'

const score = (v: Partial<Record<RoleKey, number>>) => ({ ...emptyScore(), ...v })

/** 데모용 팀원. 실제 서비스에서는 초대 코드로 들어온 사람들의 설문 결과가 들어온다. */
export const mockMembers = (): Member[] => [
  {
    id: 'm1',
    name: '나',
    avatarColor: '#7cf3c4',
    skill: score({ frontend: 4, design: 3, planning: 2, deck: 1, present: 1, backend: 2, pm: 3 }),
    taste: score({ frontend: 5, design: 3, planning: 2, deck: 1, present: 0, backend: 2, pm: 2 }),
    hours: 14,
    avoid: ['present'],
    strengths: '화면 구현이 빠르고 UI 감각이 있음',
    weaknesses: '사람들 앞에서 말하는 건 많이 떨림',
    bonus: 0,
    status: '작업실 입장',
    isMe: true,
  },
  {
    id: 'm2',
    name: '환',
    avatarColor: '#8ab4ff',
    skill: score({ planning: 4, backend: 4, pm: 3, deck: 2, present: 2, frontend: 2, design: 1 }),
    taste: score({ planning: 4, backend: 4, pm: 2, deck: 1, present: 1, frontend: 2, design: 1 }),
    hours: 18,
    avoid: [],
    strengths: '구조 설계랑 자료 조사에 강함',
    weaknesses: '디자인 감각은 자신 없음',
    bonus: 0,
    status: 'API 스펙 정리 중',
  },
  {
    id: 'm3',
    name: '지원',
    avatarColor: '#c89bff',
    skill: score({ design: 5, deck: 4, planning: 3, frontend: 2, present: 3, backend: 1, pm: 2 }),
    taste: score({ design: 5, deck: 3, planning: 2, frontend: 2, present: 2, backend: 0, pm: 1 }),
    hours: 10,
    avoid: ['backend'],
    strengths: '시각 자료 만드는 속도가 빠름',
    weaknesses: '코드 쪽은 거의 처음',
    bonus: 0,
    status: '와이어프레임 그리는 중',
  },
  {
    id: 'm4',
    name: '알라노',
    avatarColor: '#ffb86b',
    skill: score({ pm: 5, present: 4, planning: 4, backend: 3, frontend: 3, deck: 3, design: 2 }),
    taste: score({ pm: 4, present: 3, planning: 4, backend: 3, frontend: 2, deck: 2, design: 1 }),
    hours: 16,
    avoid: [],
    strengths: '전체 그림 잡고 일정 조율을 잘함',
    weaknesses: '디테일 작업은 금방 지루해함',
    bonus: 0,
    status: '진척도 점검 중',
  },
]

const inviteCode = () =>
  Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('')

const inDays = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  d.setHours(23, 59, 0, 0)
  return d.toISOString()
}

/** 대주제 > 소주제 > 작업 3단계 구조 */
export const mockProject = (): Project => ({
  name: '캡스톤 팀 프로젝트',
  goal: '팀 프로젝트 역할 분담 서비스 MVP + 발표',
  inviteCode: inviteCode(),
  room: 0,
  dueAt: inDays(9),
  topics: [
    {
      id: 'g1',
      title: '기획',
      subs: [
        {
          id: 's1',
          title: '문제 정의 · 레퍼런스',
          role: 'planning',
          tasks: [
            { id: 't1', title: '유사 서비스 3개 정리', done: true, hours: 3, ownerId: 'm2' },
            { id: 't2', title: '설문 문항 초안', done: true, hours: 2, ownerId: 'm2' },
            { id: 't3', title: '핵심 차별점 한 문장으로', done: false, hours: 1, ownerId: 'm2' },
          ],
        },
        {
          id: 's2',
          title: '화면 흐름 설계',
          role: 'design',
          tasks: [
            { id: 't4', title: '와이어프레임 (랜딩/설문/작업실)', done: true, hours: 4, ownerId: 'm3' },
            { id: 't5', title: '컬러 · 타이포 정하기', done: false, hours: 2, ownerId: 'm3' },
          ],
        },
      ],
    },
    {
      id: 'g2',
      title: '개발',
      subs: [
        {
          id: 's3',
          title: '3D 작업실',
          role: 'frontend',
          tasks: [
            { id: 't6', title: '씬 · 카메라 · 조명', done: true, hours: 3, ownerId: 'm1' },
            { id: 't7', title: '캐릭터 이동 (키보드 · 모바일)', done: false, hours: 4, ownerId: 'm1' },
            { id: 't8', title: '머리 위 상태창 · 말풍선', done: false, hours: 3, ownerId: 'm1' },
          ],
        },
        {
          id: 's4',
          title: '역할 추천 로직',
          role: 'backend',
          tasks: [
            { id: 't9', title: '점수 모델 설계', done: false, hours: 4, ownerId: 'm2' },
            { id: 't10', title: '기피 업무 가산점 반영', done: false, hours: 3, ownerId: 'm2' },
          ],
        },
      ],
    },
    {
      id: 'g3',
      title: '마무리',
      subs: [
        {
          id: 's5',
          title: '발표 자료',
          role: 'deck',
          tasks: [
            { id: 't11', title: '스토리라인 짜기', done: false, hours: 3 },
            { id: 't12', title: '슬라이드 디자인', done: false, hours: 4 },
          ],
        },
        {
          id: 's6',
          title: '데모 · 발표',
          role: 'present',
          tasks: [
            { id: 't13', title: '데모 시나리오 리허설', done: false, hours: 2 },
            { id: 't14', title: '예상 질문 정리', done: false, hours: 2 },
          ],
        },
      ],
    },
  ],
})
