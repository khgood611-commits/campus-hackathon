/**
 * 공간 안의 시설물 데이터.
 *
 * 배경은 일러스트 한 장이라 충돌 정보가 없다. 그래서 가구 충돌과 상호작용 영역을
 * 배경 비율 좌표(0~1) 위의 데이터로 따로 관리한다. 비율 좌표라서 화면 크기가
 * 바뀌어도 가구 위치와 판정이 어긋나지 않는다.
 *
 * 충돌(collision)과 상호작용(radius)은 일부러 분리했다. 책상은 지나갈 수 없지만
 * 옆에 서면 말을 걸 수 있어야 하기 때문이다.
 */

export type ItemType =
  | 'chair'
  | 'board'
  | 'sign'
  | 'shelf'
  | 'meeting'
  | 'present'
  | 'calendar'
  | 'wardrobe'
  | 'trophy'
  | 'memo'
  | 'door'

export interface Interactable {
  id: string
  type: ItemType
  /** 상호작용 중심 (배경 비율 좌표) */
  x: number
  y: number
  /** 상호작용 반경 — 가로 비율 기준 */
  radius: number
  /** "E · 앉기" 의 뒷부분 */
  label: string
  /** 열릴 패널 id. 기존 패널을 그대로 재사용한다 */
  action: string
  /** 좌석 주인 (팀원 자리). 비어 있으면 누구나 앉을 수 있다 */
  ownerId?: string
  /** 지나갈 수 없는 영역. (x, y) 는 바닥 중심 */
  collision?: { x: number; y: number; w: number; h: number }
  /** 앉았을 때 캐릭터가 놓일 자리 */
  seat?: { x: number; y: number; face: 'left' | 'right' }
}

import { TILE, buildTileRoom, type Prop } from './tilemap'

export interface SpaceDef {
  id: string
  name: string
  /** 배경 — 이미지 주소이거나, 타일로 조립한 캔버스 */
  bg: string | HTMLCanvasElement
  /** 가로/세로 비율 */
  ratio: number
  spawn: { x: number; y: number }
  /** 걸어다닐 수 있는 영역으로 끌어당긴다 */
  floor: (x: number, y: number) => { x: number; y: number }
  items: Interactable[]
  /** 캐릭터 키 — 배경 높이 대비 비율 */
  figure: number
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/* ---------------- 바닥 모양 ---------------- */

/** 카페 — 긴 테이블 앞 통로가 오른쪽 아래로 흐른다 */
const cafeFloor = (x: number, y: number) => {
  x = clamp(x, 0.345, 0.795)
  const top = 0.7 + 0.11 * (x - 0.34)
  const bottom = Math.min(0.885, 0.77 + 0.63 * (x - 0.34))
  return { x, y: clamp(y, Math.min(top, bottom), bottom) }
}

/** 넓은 홀 — 가운데 전시대를 둘러싼 마름모 통로 */
const hallFloor = (x: number, y: number) => {
  x = clamp(x, 0.19, 0.81)
  const top = 0.635 - 0.2 * Math.abs(x - 0.5)
  const bottom = 0.835 - 0.42 * Math.abs(x - 0.5)
  return { x, y: clamp(y, Math.min(top, bottom), bottom) }
}

/* ---------------- 팀 작업실 ---------------- */

/**
 * 좌석·시설물 배치.
 * 카페는 통로가 비스듬해서 좌석 줄도 같이 기울인다.
 */
const teamItems = (cafe: boolean, memberIds: string[]): Interactable[] => {
  const seatXs = cafe ? [0.44, 0.52, 0.6, 0.68] : [0.32, 0.43, 0.57, 0.68]
  const seatY = (x: number) => (cafe ? 0.73 + 0.1 * (x - 0.34) : 0.72 - 0.12 * Math.abs(x - 0.5))

  const chairs: Interactable[] = seatXs.map((sx, i) => ({
    id: `seat${i}`,
    type: 'chair',
    x: sx,
    y: seatY(sx) + 0.045,
    radius: 0.045,
    label: '앉기',
    action: 'desk',
    ownerId: memberIds[i],
    seat: { x: sx, y: seatY(sx), face: i % 2 ? 'left' : 'right' },
    // 의자 자체는 막지 않는다. 막으면 앉으러 갈 수가 없다
  }))

  const board: Interactable = cafe
    ? {
        id: 'board',
        type: 'board',
        x: 0.775,
        y: 0.7,
        radius: 0.06,
        label: '팀 칠판 보기',
        action: 'board',
        collision: { x: 0.775, y: 0.69, w: 0.1, h: 0.03 },
      }
    : {
        id: 'board',
        type: 'board',
        x: 0.5,
        y: 0.6,
        radius: 0.07,
        label: '팀 칠판 보기',
        action: 'board',
        collision: { x: 0.5, y: 0.6, w: 0.16, h: 0.04 },
      }

  const shelf: Interactable = {
    id: 'shelf',
    type: 'shelf',
    x: cafe ? 0.37 : 0.23,
    y: cafe ? 0.72 : 0.7,
    radius: 0.055,
    label: '자료실 열기',
    action: 'files',
    collision: { x: cafe ? 0.37 : 0.23, y: cafe ? 0.71 : 0.69, w: 0.08, h: 0.03 },
  }

  const meeting: Interactable = {
    id: 'meeting',
    type: 'meeting',
    x: cafe ? 0.56 : 0.5,
    y: cafe ? 0.69 : 0.7,
    radius: 0.075,
    label: '회의 참여',
    action: 'meeting',
    collision: { x: cafe ? 0.56 : 0.5, y: cafe ? 0.68 : 0.69, w: 0.2, h: 0.04 },
  }

  const present: Interactable = {
    id: 'present',
    type: 'present',
    x: cafe ? 0.72 : 0.77,
    y: cafe ? 0.8 : 0.69,
    radius: 0.055,
    label: '발표 준비',
    action: 'present',
  }

  return [...chairs, board, shelf, meeting, present]
}

export const teamSpace = (roomIndex: number, roomName: string, memberIds: string[]): SpaceDef => {
  const cafe = roomIndex === 0
  return {
    id: 'team',
    name: roomName,
    bg: `/rooms/${roomIndex}.webp`,
    ratio: cafe ? 2 : 1.5,
    spawn: cafe ? { x: 0.63, y: 0.83 } : { x: 0.5, y: 0.78 },
    floor: cafe ? cafeFloor : hallFloor,
    items: teamItems(cafe, memberIds),
    figure: cafe ? 0.19 : 0.135,
  }
}

/* ---------------- 개인 방 ---------------- */

/** 개인 방 격자 — 가로 6 x 세로 5 칸 */
const ROOM_COLS = 6
const ROOM_ROWS = 5

/**
 * 개인 방은 디자인 리소스의 가구 타일로 조립한다.
 * 바깥 지도의 오두막 에셋은 건드리지 않고, 안쪽만 타일로 만든 것이다.
 */
export const myRoomSpace = async (): Promise<SpaceDef> => {
  const props: Prop[] = [
    { i: TILE.DESK, gx: 0, gy: 1 },      // 책상 + 노트북
    { i: TILE.BOARD, gx: 0, gy: 0 },     // 메모판
    { i: TILE.PLANTER, gx: 2, gy: 0 },   // 화단 (달력 자리 대용)
    { i: TILE.RACK, gx: 4, gy: 0 },      // 진열대
    { i: TILE.LAMP, gx: 5, gy: 1 },      // 조명
    { i: TILE.BENCH, gx: 4, gy: 3 },
    { i: TILE.BIN, gx: 5, gy: 4 },
    { i: TILE.TREE, gx: 0, gy: 4 },
  ]

  const built = await buildTileRoom({
    theme: 'modern',
    cols: ROOM_COLS,
    rows: ROOM_ROWS,
    floorAt: () => TILE.FLOOR_A,
    walls: { back: TILE.WALL_A, side: TILE.WALL_B },
    props,
    backdrop: '#1b2033',
  })

  const n = built.cellToNorm
  const spawn = n(3, 3)

  const items: Interactable[] = [
    {
      id: 'mydesk',
      type: 'chair',
      ...n(1, 1),
      radius: 0.07,
      label: '앉아서 내 업무 보기',
      action: 'desk',
      seat: n(1, 1),
      collision: { ...n(0, 1), w: 0.13, h: 0.02 },
    } as unknown as Interactable,
    {
      id: 'memo',
      type: 'memo',
      ...n(0, 0),
      radius: 0.07,
      label: '메모판',
      action: 'memo',
    },
    {
      id: 'calendar',
      type: 'calendar',
      ...n(2, 0),
      radius: 0.07,
      label: '개인 일정 확인',
      action: 'calendar',
    },
    {
      id: 'trophy',
      type: 'trophy',
      ...n(4, 0),
      radius: 0.07,
      label: '트로피 진열장',
      action: 'trophy',
    },
    {
      id: 'wardrobe',
      type: 'wardrobe',
      ...n(4, 3),
      radius: 0.07,
      label: '옷장 (캐릭터 꾸미기)',
      action: 'wardrobe',
    },
  ]

  // 좌석은 타일 윗면보다 조금 뒤에 앉아야 책상에 가려진다
  const deskSeat = n(1, 1)
  items[0].seat = { x: deskSeat.x, y: deskSeat.y - 0.012, face: 'right' }

  // 격자 가장자리 안쪽으로만 걸어다닌다
  const a = n(0, 0)
  const b = n(ROOM_COLS - 1, ROOM_ROWS - 1)
  const left = n(0, ROOM_ROWS - 1)
  const right = n(ROOM_COLS - 1, 0)

  return {
    id: 'myroom',
    name: '내 방',
    bg: built.canvas,
    ratio: built.ratio,
    spawn,
    // 마름모 바닥 — 격자 네 꼭짓점을 잇는 영역 안으로 끌어당긴다
    floor: (x, y) => {
      const cx = (left.x + right.x) / 2
      const cy = (a.y + b.y) / 2
      const rx = (right.x - left.x) / 2
      const ry = (b.y - a.y) / 2
      let dx = (x - cx) / rx
      let dy = (y - cy) / ry
      const d = Math.abs(dx) + Math.abs(dy)
      if (d > 0.92) {
        dx = (dx / d) * 0.92
        dy = (dy / d) * 0.92
      }
      return { x: cx + dx * rx, y: cy + dy * ry }
    },
    items,
    figure: 0.16,
  }
}
