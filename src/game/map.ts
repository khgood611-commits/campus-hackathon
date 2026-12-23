import { TILE, hash } from './pixel'
import { SOLID, T, type TileId } from './tiles'
import { makeBuilding, makeFurniture, makeRock, makeSign, makeTree } from './sprites'
import { ROLES } from '../state/roles'
import type { RoleKey } from '../state/types'

/**
 * 맵 한 장. 바깥 마을과 실내가 같은 구조를 쓴다.
 *
 * 좌표 규칙
 *  - ground / blocked 는 타일 단위
 *  - object 와 portal 의 위치는 픽셀 단위이고, 오브젝트는 '발밑(아래쪽 변)' 기준이다.
 *    발밑을 기준으로 정렬해야 캐릭터가 나무·건물 뒤로 자연스럽게 가려진다.
 */

export interface MapObject {
  sprite: HTMLCanvasElement
  /** 가로 중심 */
  x: number
  /** 발밑 */
  y: number
  /** 밟고 지나갈 수 없는 영역 (발밑 기준 상대 좌표) */
  block?: { w: number; h: number }
  /** 가까이 가면 뜨는 안내 */
  hint?: string
}

export interface Portal {
  x: number
  y: number
  w: number
  h: number
  to: string
  /** 도착 지점 (픽셀) */
  spawn: { x: number; y: number }
  label: string
}

export interface GameMap {
  id: string
  name: string
  w: number
  h: number
  ground: TileId[]
  /** 지형 외 추가 충돌 */
  blocked: boolean[]
  objects: MapObject[]
  portals: Portal[]
  indoor: boolean
  /** 역할 책상 위치 (작업실에서 진척도 표시) */
  roleDesks?: { role: RoleKey; x: number; y: number }[]
}

const idx = (m: { w: number }, tx: number, ty: number) => ty * m.w + tx

const fill = (m: GameMap, x0: number, y0: number, w: number, h: number, t: TileId) => {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++)
      if (x >= 0 && y >= 0 && x < m.w && y < m.h) m.ground[idx(m, x, y)] = t
}

const blockTiles = (m: GameMap, x0: number, y0: number, w: number, h: number) => {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++)
      if (x >= 0 && y >= 0 && x < m.w && y < m.h) m.blocked[idx(m, x, y)] = true
}

const blank = (id: string, name: string, w: number, h: number, base: TileId, indoor: boolean): GameMap => ({
  id,
  name,
  w,
  h,
  ground: new Array(w * h).fill(base),
  blocked: new Array(w * h).fill(false),
  objects: [],
  portals: [],
  indoor,
})

/* ---------------- 바깥 마을 ---------------- */

export const OVERWORLD = 'village'

export const buildOverworld = (): GameMap => {
  const W = 46
  const H = 36
  const m = blank(OVERWORLD, '길드 마을', W, H, T.GRASS, false)

  // 잔디 변주 — 같은 타일만 깔면 바둑판처럼 보인다
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const n = hash(x, y, 101)
      m.ground[idx(m, x, y)] =
        n > 0.93 ? T.GRASS_FLOWER : n > 0.8 ? T.GRASS_TUFT : n > 0.45 ? T.GRASS2 : T.GRASS
    }

  // 강 — 아래쪽을 가로지른다
  for (let x = 0; x < W; x++) {
    const wob = Math.round(Math.sin(x * 0.28) * 1.4)
    fill(m, x, 25 + wob, 1, 4, T.WATER)
    m.ground[idx(m, x, 24 + wob)] = T.SHORE
  }

  // 중앙 길 (세로) — 아래 입구에서 광장까지
  for (let y = 9; y < H; y++) {
    const wob = Math.round(Math.sin(y * 0.22) * 1.6)
    fill(m, 21 + wob, y, 3, 1, hash(0, y, 3) > 0.7 ? T.PATH_WORN : T.PATH)
  }
  // 다리
  for (let y = 24; y < 30; y++) {
    const wob = Math.round(Math.sin(y * 0.22) * 1.6)
    fill(m, 21 + wob, y, 3, 1, T.BRIDGE)
  }

  // 광장
  fill(m, 16, 9, 14, 6, T.STONE)

  // 좌우 갈림길
  fill(m, 8, 11, 9, 2, T.PATH)
  fill(m, 29, 11, 9, 2, T.PATH)
  fill(m, 8, 13, 2, 9, T.PATH)
  fill(m, 8, 21, 6, 2, T.PATH)

  // 가장자리 울타리(수풀)
  for (let x = 0; x < W; x++) {
    m.ground[idx(m, x, 0)] = T.HEDGE
    m.ground[idx(m, x, 1)] = T.HEDGE
  }
  for (let y = 0; y < H; y++) {
    m.ground[idx(m, 0, y)] = T.HEDGE
    m.ground[idx(m, W - 1, y)] = T.HEDGE
  }

  /* ----- 건물 ----- */

  const place = (
    spec: Parameters<typeof makeBuilding>[0],
    tx: number,
    ty: number,
    to: string,
    label: string,
  ) => {
    const sprite = makeBuilding(spec)
    const x = tx * TILE + (spec.tw * TILE) / 2
    const y = (ty + spec.th) * TILE
    m.objects.push({ sprite, x, y, hint: label })

    // 건물 전체를 막되 문 한 칸은 열어둔다.
    // (전부 막으면 포털 타일에 발을 올릴 수가 없어서 안으로 못 들어간다)
    blockTiles(m, tx, ty, spec.tw, spec.th)
    const doorTx = tx + spec.doorCol
    const doorTy = ty + spec.th - 1
    m.blocked[idx(m, doorTx, doorTy)] = false

    m.portals.push({
      x: doorTx * TILE,
      y: doorTy * TILE,
      w: TILE,
      h: TILE,
      to,
      spawn: { x: 0, y: 0 }, // 실내를 연결할 때 채운다
      label,
    })
    // 문 앞 발판
    fill(m, tx + spec.doorCol, ty + spec.th, 1, 1, T.PATH_WORN)
  }

  place(
    { tw: 7, th: 6, roof: '#b5503c', roofDark: '#8a3a2c', roofLight: '#d16a51', wall: '#c99a5b', doorCol: 3 },
    19,
    3,
    'hall',
    '회의소 · 모여서 논의',
  )
  place(
    { tw: 5, th: 5, roof: '#4e7fb5', roofDark: '#36608f', roofLight: '#6a9ed1', wall: '#d8c49a', doorCol: 2 },
    6,
    6,
    'studio',
    '작업실 · 진척도 확인',
  )
  place(
    { tw: 5, th: 5, roof: '#b58b3c', roofDark: '#8a682c', roofLight: '#d1a851', wall: '#e2d2ad', doorCol: 2 },
    33,
    6,
    'gallery',
    '기록관 · 트로피',
  )
  place(
    { tw: 4, th: 4, roof: '#7a5ca8', roofDark: '#5d4482', roofLight: '#9472c4', wall: '#d8c49a', doorCol: 1 },
    9,
    17,
    'room',
    '내 방 · 꾸미기',
  )

  /* ----- 나무 · 소품 ----- */

  const normalTree = makeTree(false)
  const cherryTree = makeTree(true)

  const treeSpots: [number, number, boolean][] = [
    [3, 5, true], [3, 9, true], [4, 14, false], [3, 20, false], [4, 24, false],
    [14, 4, true], [16, 6, true], [28, 5, true], [31, 4, true], [42, 6, true],
    [41, 11, false], [42, 16, false], [40, 21, false], [12, 22, false], [17, 20, false],
    [26, 19, false], [31, 21, false], [36, 24, false], [6, 31, false], [13, 32, false],
    [27, 31, false], [34, 32, false], [40, 30, false], [18, 33, false],
  ]
  for (const [tx, ty, cherry] of treeSpots) {
    m.objects.push({
      sprite: cherry ? cherryTree : normalTree,
      x: tx * TILE + TILE / 2,
      y: ty * TILE + TILE,
      block: { w: 14, h: 8 },
    })
    blockTiles(m, tx, ty, 1, 1)
  }

  const rock = makeRock()
  for (const [tx, ty] of [[26, 16], [33, 19], [11, 28], [37, 14]] as [number, number][]) {
    m.objects.push({ sprite: rock, x: tx * TILE + TILE / 2, y: ty * TILE + TILE, block: { w: 16, h: 8 } })
    blockTiles(m, tx, ty, 1, 1)
  }

  m.objects.push({
    sprite: makeSign(),
    x: 20 * TILE + 8,
    y: 16 * TILE,
    block: { w: 12, h: 6 },
    hint: '길드 마을 — 북쪽 회의소, 서쪽 작업실, 동쪽 기록관',
  })
  blockTiles(m, 20, 15, 1, 1)

  return m
}

/* ---------------- 실내 ---------------- */

/** 포켓몬식 방 틀: 위 두 줄은 벽, 나머지는 마루, 아래 가운데가 출구 */
const interiorShell = (id: string, name: string, W: number, H: number): GameMap => {
  const m = blank(id, name, W, H, T.FLOOR, true)

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (y === 0) m.ground[idx(m, x, y)] = T.WALL_TOP
      else if (y === 1 || y === 2) m.ground[idx(m, x, y)] = T.WALL
      else m.ground[idx(m, x, y)] = (x + y) % 2 === 0 ? T.FLOOR : T.FLOOR2
    }
  blockTiles(m, 0, 0, W, 3)
  // 좌우 끝도 막는다 (벽 안쪽)
  for (let y = 3; y < H; y++) {
    m.blocked[idx(m, 0, y)] = true
    m.blocked[idx(m, W - 1, y)] = true
  }
  blockTiles(m, 0, H - 1, W, 1)

  // 출구 매트
  const doorX = Math.floor(W / 2)
  m.ground[idx(m, doorX, H - 1)] = T.MAT
  m.blocked[idx(m, doorX, H - 1)] = false
  m.portals.push({
    x: doorX * TILE,
    y: (H - 1) * TILE,
    w: TILE,
    h: TILE,
    to: OVERWORLD,
    spawn: { x: 0, y: 0 },
    label: '나가기',
  })
  return m
}

export const buildInterior = (kind: string): GameMap => {
  if (kind === 'hall') {
    const m = interiorShell('hall', '회의소', 15, 11)
    // 가운데 러그 + 원탁 느낌의 의자 배치
    fill(m, 5, 5, 5, 4, T.RUG)
    m.objects.push({ sprite: makeFurniture('board'), x: 7 * TILE + 8, y: 3 * TILE + 4 })
    const chair = makeFurniture('chair')
    for (const [tx, ty] of [[5, 5], [9, 5], [5, 8], [9, 8], [7, 4]] as [number, number][]) {
      m.objects.push({ sprite: chair, x: tx * TILE + 8, y: ty * TILE + TILE, block: { w: 12, h: 6 } })
      m.blocked[idx(m, tx, ty)] = true
    }
    const plant = makeFurniture('plant')
    for (const [tx, ty] of [[1, 3], [13, 3]] as [number, number][]) {
      m.objects.push({ sprite: plant, x: tx * TILE + 8, y: ty * TILE + TILE, block: { w: 12, h: 6 } })
      m.blocked[idx(m, tx, ty)] = true
    }
    return m
  }

  if (kind === 'studio') {
    const m = interiorShell('studio', '작업실', 17, 13)
    m.roleDesks = []
    const desk = makeFurniture('desk')
    // 역할 7개를 벽을 따라 두 줄로
    const spots: [number, number][] = [
      [2, 4], [6, 4], [10, 4], [14, 4],
      [2, 9], [6, 9], [10, 9],
    ]
    ROLES.forEach((r, i) => {
      const [tx, ty] = spots[i]
      const x = tx * TILE + TILE
      const y = ty * TILE + TILE
      m.objects.push({ sprite: desk, x, y, block: { w: 30, h: 8 }, hint: `${r.emoji} ${r.label}` })
      blockTiles(m, tx, ty - 1, 2, 1)
      m.roleDesks!.push({ role: r.key, x, y })
    })
    return m
  }

  if (kind === 'gallery') {
    const m = interiorShell('gallery', '기록관', 13, 10)
    fill(m, 2, 4, 9, 4, T.RUG)
    return m
  }

  const m = interiorShell('room', '내 방', 11, 9)
  fill(m, 3, 4, 5, 3, T.RUG)
  m.objects.push({ sprite: makeFurniture('desk'), x: 2 * TILE + TILE, y: 4 * TILE + TILE, block: { w: 30, h: 8 } })
  blockTiles(m, 2, 3, 2, 1)
  m.objects.push({ sprite: makeFurniture('plant'), x: 9 * TILE, y: 4 * TILE + TILE, block: { w: 12, h: 6 } })
  return m
}

/* ---------------- 충돌 ---------------- */

/** 캐릭터 발밑 사각형이 지나갈 수 있는지 */
export const canWalk = (m: GameMap, x: number, y: number, halfW = 5, footH = 4): boolean => {
  const pts: [number, number][] = [
    [x - halfW, y - footH],
    [x + halfW, y - footH],
    [x - halfW, y - 1],
    [x + halfW, y - 1],
  ]
  for (const [px0, py0] of pts) {
    const tx = Math.floor(px0 / TILE)
    const ty = Math.floor(py0 / TILE)
    if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) return false
    if (SOLID.has(m.ground[idx(m, tx, ty)])) return false
    if (m.blocked[idx(m, tx, ty)]) return false
  }
  for (const o of m.objects) {
    if (!o.block) continue
    const l = o.x - o.block.w / 2
    const r = o.x + o.block.w / 2
    const t = o.y - o.block.h
    const b = o.y
    if (x + halfW > l && x - halfW < r && y > t && y - footH < b) return false
  }
  return true
}

export const portalAt = (m: GameMap, x: number, y: number): Portal | null => {
  for (const p of m.portals)
    if (x >= p.x - 2 && x <= p.x + p.w + 2 && y >= p.y && y <= p.y + p.h) return p
  return null
}
