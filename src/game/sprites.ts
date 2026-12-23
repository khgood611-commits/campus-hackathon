import { PAL, TILE, hash, makeCanvas, outline, rect } from './pixel'

/**
 * 캐릭터 · 건물 · 나무 스프라이트. 전부 코드로 그려서 캔버스에 구워둔다.
 *
 * 캐릭터는 4방향 x 3프레임(정지 · 왼발 · 오른발)을 한 장에 담는다.
 * 레이아웃: 가로 = 프레임, 세로 = 방향(down, left, right, up)
 */

export const CH_W = 16
export const CH_H = 22
export const DIRS = ['down', 'left', 'right', 'up'] as const
export type Dir = (typeof DIRS)[number]

export interface Look {
  skin: string
  hair: string
  shirt: string
  pants: string
  /** 해금으로 얻는 모자 (없으면 undefined) */
  hat?: string
}

export const DEFAULT_LOOK: Look = {
  skin: '#f2cfa8',
  hair: '#3b2b22',
  shirt: '#4e8ef0',
  pants: '#3a4668',
}

/* ---------------- 캐릭터 ---------------- */

const drawChar = (
  c: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  look: Look,
  dir: Dir,
  frame: number,
) => {
  const { skin, hair, shirt, pants } = look
  const back = dir === 'up'
  const side = dir === 'left' || dir === 'right'

  // 머리
  rect(c, ox + 4, oy + 3, 8, 7, skin)
  rect(c, ox + 3, oy + 2, 10, 4, hair)
  rect(c, ox + 3, oy + 5, 1, 3, hair)
  rect(c, ox + 12, oy + 5, 1, 3, hair)
  if (back) rect(c, ox + 4, oy + 3, 8, 6, hair)

  // 눈
  if (!back) {
    if (side) {
      const ex = dir === 'left' ? 5 : 9
      rect(c, ox + ex, oy + 6, 2, 2, PAL.outline)
    } else {
      rect(c, ox + 5, oy + 6, 2, 2, PAL.outline)
      rect(c, ox + 9, oy + 6, 2, 2, PAL.outline)
    }
  }

  if (look.hat) {
    rect(c, ox + 2, oy + 1, 12, 3, look.hat)
    rect(c, ox + 4, oy - 1, 8, 2, look.hat)
  }

  // 몸통
  rect(c, ox + 4, oy + 10, 8, 7, shirt)
  // 팔
  const swing = frame === 1 ? 1 : frame === 2 ? -1 : 0
  rect(c, ox + 2, oy + 11 + swing, 2, 5, shirt)
  rect(c, ox + 12, oy + 11 - swing, 2, 5, shirt)
  rect(c, ox + 2, oy + 15 + swing, 2, 2, skin)
  rect(c, ox + 12, oy + 15 - swing, 2, 2, skin)

  // 다리 — 프레임마다 엇갈리게
  const l = frame === 1 ? 1 : 0
  const r = frame === 2 ? 1 : 0
  rect(c, ox + 4, oy + 17, 3, 4 - l, pants)
  rect(c, ox + 9, oy + 17, 3, 4 - r, pants)
  rect(c, ox + 4, oy + 21 - l, 3, 1, PAL.outline)
  rect(c, ox + 9, oy + 21 - r, 3, 1, PAL.outline)
}

const charCache = new Map<string, HTMLCanvasElement>()

/** 외형 하나당 시트 한 장 (4방향 x 3프레임) */
export const getCharSheet = (look: Look): HTMLCanvasElement => {
  const key = JSON.stringify(look)
  const hit = charCache.get(key)
  if (hit) return hit

  const { canvas, ctx } = makeCanvas(CH_W * 3, CH_H * 4)
  DIRS.forEach((dir, di) => {
    for (let f = 0; f < 3; f++) {
      const sub = makeCanvas(CH_W, CH_H)
      drawChar(sub.ctx, 0, 0, look, dir, f)
      outline(sub.ctx, CH_W, CH_H)
      ctx.drawImage(sub.canvas, f * CH_W, di * CH_H)
    }
  })
  charCache.set(key, canvas)
  return canvas
}

/* ---------------- 나무 ---------------- */

const blob = (
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  seed: number,
) => {
  for (let y = -ry; y <= ry; y++)
    for (let x = -rx; x <= rx; x++) {
      const d = (x * x) / (rx * rx) + (y * y) / (ry * ry)
      if (d <= 1 - hash(x, y, seed) * 0.18) rect(c, cx + x, cy + y, 1, 1, color)
    }
}

export const makeTree = (blossom: boolean): HTMLCanvasElement => {
  const w = 40
  const h = 48
  const { canvas, ctx } = makeCanvas(w, h)

  // 줄기
  rect(ctx, 18, 30, 5, 16, PAL.trunk)
  rect(ctx, 18, 30, 2, 16, PAL.trunkDark)

  const dark = blossom ? PAL.blossomDark : PAL.leafDark
  const mid = blossom ? PAL.blossom : PAL.leaf
  const light = blossom ? PAL.blossomLight : PAL.leafLight

  blob(ctx, 20, 20, 18, 15, dark, 1)
  blob(ctx, 20, 18, 16, 13, mid, 2)
  blob(ctx, 15, 14, 9, 7, light, 3)
  blob(ctx, 28, 22, 7, 5, light, 4)

  outline(ctx, w, h)
  return canvas
}

/* ---------------- 건물 ---------------- */

export interface BuildingSpec {
  /** 타일 단위 크기 */
  tw: number
  th: number
  roof: string
  roofDark: string
  roofLight: string
  wall: string
  /** 문이 있는 타일 열 (왼쪽부터 0) */
  doorCol: number
}

/**
 * 레퍼런스의 집 느낌: 가파른 기와지붕 + 목조 벽 + 아치형 문.
 * 지붕이 벽보다 넓게 튀어나오고 아래쪽에 그림자가 진다.
 */
export const makeBuilding = (spec: BuildingSpec): HTMLCanvasElement => {
  const w = spec.tw * TILE
  const h = spec.th * TILE
  const { canvas, ctx } = makeCanvas(w, h)

  const roofH = Math.round(h * 0.52)
  const wallTop = roofH - 4

  // 벽
  rect(ctx, 3, wallTop, w - 6, h - wallTop - 2, spec.wall)
  for (let y = wallTop; y < h - 2; y++)
    for (let x = 3; x < w - 3; x++)
      if (hash(x, y, 9) > 0.92) rect(ctx, x, y, 1, 1, PAL.woodLight)
  // 기둥
  rect(ctx, 3, wallTop, 3, h - wallTop - 2, PAL.woodDark)
  rect(ctx, w - 6, wallTop, 3, h - wallTop - 2, PAL.woodDark)
  rect(ctx, 3, h - 4, w - 6, 2, PAL.woodDark)

  // 지붕 — 사다리꼴을 한 줄씩 그린다
  for (let y = 0; y < roofH; y++) {
    const t = y / roofH
    const inset = Math.round((1 - t) * (w * 0.3))
    const x0 = inset
    const x1 = w - inset
    rect(ctx, x0, y, x1 - x0, 1, y % 4 === 3 ? spec.roofDark : spec.roof)
    rect(ctx, x0, y, 1, 1, spec.roofDark)
    rect(ctx, x1 - 1, y, 1, 1, spec.roofDark)
    if (y % 4 === 0) rect(ctx, x0 + 1, y, x1 - x0 - 2, 1, spec.roofLight)
  }
  // 처마
  rect(ctx, 0, roofH - 4, w, 4, spec.roofDark)
  rect(ctx, 0, roofH - 4, w, 1, spec.roofLight)

  // 창문
  const winY = wallTop + 5
  for (let i = 0; i < spec.tw; i++) {
    if (i === spec.doorCol) continue
    const x = 8 + i * TILE
    if (x + 10 > w - 6) continue
    rect(ctx, x, winY, 10, 9, PAL.doorDark)
    rect(ctx, x + 1, winY + 1, 8, 7, PAL.window)
    rect(ctx, x + 5, winY + 1, 1, 7, PAL.doorDark)
    rect(ctx, x - 1, winY + 9, 12, 2, PAL.woodDark)
  }

  // 문 — 아치형
  const dx = 4 + spec.doorCol * TILE
  const dh = 20
  const dy = h - 2 - dh
  rect(ctx, dx, dy, 14, dh, PAL.doorDark)
  rect(ctx, dx + 1, dy + 3, 12, dh - 4, PAL.door)
  rect(ctx, dx + 3, dy, 8, 4, PAL.doorDark)
  rect(ctx, dx + 4, dy + 1, 6, 3, PAL.door)
  rect(ctx, dx + 10, dy + 11, 2, 2, PAL.window)

  outline(ctx, w, h)
  return canvas
}

/* ---------------- 소품 ---------------- */

export const makeRock = (): HTMLCanvasElement => {
  const { canvas, ctx } = makeCanvas(18, 14)
  blob(ctx, 9, 8, 8, 5, PAL.stoneDark, 12)
  blob(ctx, 8, 7, 6, 4, PAL.stone, 13)
  blob(ctx, 6, 5, 3, 2, PAL.stoneLight, 14)
  outline(ctx, 18, 14)
  return canvas
}

export const makeSign = (): HTMLCanvasElement => {
  const { canvas, ctx } = makeCanvas(16, 20)
  rect(ctx, 7, 10, 2, 9, PAL.trunkDark)
  rect(ctx, 1, 3, 14, 9, PAL.wood)
  rect(ctx, 1, 3, 14, 2, PAL.woodLight)
  rect(ctx, 3, 7, 10, 1, PAL.woodDark)
  rect(ctx, 3, 9, 7, 1, PAL.woodDark)
  outline(ctx, 16, 20)
  return canvas
}

export const makeCloud = (): HTMLCanvasElement => {
  const { canvas, ctx } = makeCanvas(56, 26)
  blob(ctx, 20, 16, 15, 8, PAL.cloud, 21)
  blob(ctx, 34, 13, 12, 9, PAL.cloud, 22)
  blob(ctx, 44, 17, 9, 6, PAL.cloud, 23)
  return canvas
}

/** 실내 가구 — 책상, 의자, 화이트보드, 화분 */
export const makeFurniture = (kind: 'desk' | 'chair' | 'board' | 'plant' | 'trophy'): HTMLCanvasElement => {
  if (kind === 'desk') {
    const { canvas, ctx } = makeCanvas(32, 24)
    rect(ctx, 1, 6, 30, 10, '#8a5c3a')
    rect(ctx, 1, 6, 30, 3, '#a8734a')
    rect(ctx, 3, 16, 3, 7, '#6f482d')
    rect(ctx, 26, 16, 3, 7, '#6f482d')
    // 모니터
    rect(ctx, 9, 0, 14, 8, '#2b3350')
    rect(ctx, 10, 1, 12, 6, '#7fd8ff')
    rect(ctx, 14, 8, 4, 2, '#2b3350')
    outline(ctx, 32, 24)
    return canvas
  }
  if (kind === 'chair') {
    const { canvas, ctx } = makeCanvas(14, 18)
    rect(ctx, 1, 2, 12, 8, '#4a5a8a')
    rect(ctx, 1, 10, 12, 3, '#3a476b')
    rect(ctx, 3, 13, 2, 4, '#2b3350')
    rect(ctx, 9, 13, 2, 4, '#2b3350')
    outline(ctx, 14, 18)
    return canvas
  }
  if (kind === 'board') {
    const { canvas, ctx } = makeCanvas(48, 26)
    rect(ctx, 0, 0, 48, 24, '#8a6f52')
    rect(ctx, 2, 2, 44, 19, '#f2f5fb')
    for (let i = 0; i < 5; i++) rect(ctx, 5 + i * 9, 5, 6, 6, ['#e46a9d', '#f6e05e', '#5ad3ea', '#63b24a', '#c89bff'][i])
    rect(ctx, 5, 15, 26, 2, '#b8c0d0')
    outline(ctx, 48, 26)
    return canvas
  }
  if (kind === 'trophy') {
    const { canvas, ctx } = makeCanvas(16, 20)
    rect(ctx, 5, 14, 6, 3, '#8a5c3a')
    rect(ctx, 3, 17, 10, 2, '#6f482d')
    rect(ctx, 4, 3, 8, 9, '#f6c93e')
    rect(ctx, 2, 4, 2, 4, '#f6c93e')
    rect(ctx, 12, 4, 2, 4, '#f6c93e')
    rect(ctx, 6, 5, 4, 5, '#ffe89a')
    rect(ctx, 6, 12, 4, 2, '#d9a62c')
    outline(ctx, 16, 20)
    return canvas
  }
  const { canvas, ctx } = makeCanvas(16, 22)
  rect(ctx, 4, 14, 8, 7, '#8a5c3a')
  rect(ctx, 4, 14, 8, 2, '#a8734a')
  blob(ctx, 8, 9, 6, 6, PAL.leafDark, 31)
  blob(ctx, 7, 8, 4, 4, PAL.leaf, 32)
  outline(ctx, 16, 22)
  return canvas
}
