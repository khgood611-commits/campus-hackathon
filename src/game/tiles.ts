import { PAL, TILE, hash, makeCanvas, rect } from './pixel'

/**
 * 타일 아틀라스. 각 타일을 16x16으로 한 번 그려서 가로로 이어 붙여 두고,
 * 맵을 그릴 때는 거기서 잘라 복사만 한다.
 */

export const T = {
  GRASS: 0,
  GRASS2: 1,
  GRASS_TUFT: 2,
  GRASS_FLOWER: 3,
  PATH: 4,
  PATH2: 5,
  PATH_WORN: 6,
  STONE: 7,
  WATER: 8,
  WATER2: 9,
  SHORE: 10,
  BRIDGE: 11,
  HEDGE: 12,
  // 실내
  FLOOR: 13,
  FLOOR2: 14,
  RUG: 15,
  WALL: 16,
  WALL_TOP: 17,
  MAT: 18,
} as const

export type TileId = (typeof T)[keyof typeof T]

/** 지나갈 수 없는 타일 */
export const SOLID: ReadonlySet<number> = new Set([T.WATER, T.WATER2, T.HEDGE, T.WALL, T.WALL_TOP])

const TILE_COUNT = 19

type Ctx = CanvasRenderingContext2D

/* ---------------- 타일별 그리기 ---------------- */

const grass = (c: Ctx, ox: number, seed: number, flower?: string, tuft?: boolean) => {
  rect(c, ox, 0, TILE, TILE, PAL.grass)
  // 결이 보이도록 밝고 어두운 점을 흩뿌린다
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const n = hash(x, y, seed)
      if (n > 0.86) rect(c, ox + x, y, 1, 1, PAL.grassLight)
      else if (n < 0.1) rect(c, ox + x, y, 1, 1, PAL.grassDark)
    }
  if (tuft) {
    // 풀 포기
    for (const [bx, by] of [
      [4, 9],
      [10, 5],
      [12, 12],
    ]) {
      rect(c, ox + bx, by - 2, 1, 3, PAL.grassDeep)
      rect(c, ox + bx - 1, by - 1, 1, 2, PAL.grassDark)
      rect(c, ox + bx + 1, by - 1, 1, 2, PAL.grassDark)
    }
  }
  if (flower) {
    for (const [bx, by] of [
      [3, 4],
      [11, 10],
      [7, 13],
    ]) {
      rect(c, ox + bx, by, 2, 2, flower)
      rect(c, ox + bx, by, 1, 1, PAL.white)
    }
  }
}

const path = (c: Ctx, ox: number, seed: number, worn = false) => {
  rect(c, ox, 0, TILE, TILE, PAL.path)
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const n = hash(x, y, seed)
      if (n > 0.88) rect(c, ox + x, y, 1, 1, PAL.pathLight)
      else if (n < 0.12) rect(c, ox + x, y, 1, 1, PAL.pathDark)
    }
  // 레퍼런스의 길은 큼직한 사각 포석이 보인다
  rect(c, ox, 0, TILE, 1, PAL.pathDark)
  rect(c, ox, 0, 1, TILE, PAL.pathDark)
  if (worn) {
    rect(c, ox + 5, 6, 3, 2, PAL.pathDark)
    rect(c, ox + 10, 11, 2, 2, PAL.pathDark)
  }
}

const stone = (c: Ctx, ox: number) => {
  rect(c, ox, 0, TILE, TILE, PAL.stone)
  for (let y = 0; y < TILE; y += 8)
    for (let x = 0; x < TILE; x += 8) {
      const off = (y / 8) % 2 ? 4 : 0
      rect(c, ox + x + off, y, 7, 7, PAL.stoneLight)
      rect(c, ox + x + off, y, 7, 1, PAL.stoneDark)
    }
  rect(c, ox, 0, TILE, 1, PAL.stoneDark)
}

const water = (c: Ctx, ox: number, frame: number) => {
  rect(c, ox, 0, TILE, TILE, PAL.water)
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const n = hash(x, y, 7)
      if (n > 0.9) rect(c, ox + x, y, 1, 1, PAL.waterDark)
    }
  // 물결 — 프레임마다 어긋나게 그려 흐르는 느낌을 준다
  for (let i = 0; i < 3; i++) {
    const y = 3 + i * 5
    const x = (frame * 3 + i * 6) % TILE
    rect(c, ox + x, y, 4, 1, PAL.waterLight)
    rect(c, ox + ((x + 8) % TILE), y + 2, 3, 1, PAL.waterLight)
  }
}

/** 물가 — 잔디에서 물로 넘어가는 가장자리 */
const shore = (c: Ctx, ox: number) => {
  rect(c, ox, 0, TILE, TILE, PAL.water)
  rect(c, ox, 0, TILE, 6, PAL.grass)
  for (let x = 0; x < TILE; x++) {
    const h = 5 + Math.round(hash(x, 3, 11) * 3)
    rect(c, ox + x, 0, 1, h, PAL.grass)
    rect(c, ox + x, h, 1, 1, PAL.grassDark)
    rect(c, ox + x, h + 1, 1, 1, PAL.waterLight)
  }
}

const bridge = (c: Ctx, ox: number) => {
  rect(c, ox, 0, TILE, TILE, PAL.water)
  rect(c, ox, 1, TILE, 14, PAL.woodDark)
  for (let y = 2; y < 14; y += 3) rect(c, ox, y, TILE, 2, PAL.wood)
  rect(c, ox, 1, TILE, 1, PAL.woodLight)
  rect(c, ox, 14, TILE, 1, PAL.woodDark)
}

const hedge = (c: Ctx, ox: number) => {
  rect(c, ox, 0, TILE, TILE, PAL.leafDark)
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const n = hash(x, y, 23)
      if (n > 0.72) rect(c, ox + x, y, 1, 1, PAL.leaf)
      if (n > 0.93) rect(c, ox + x, y, 1, 1, PAL.leafLight)
    }
  rect(c, ox, 0, TILE, 1, PAL.leafLight)
}

/* ----- 실내 (포켓몬식) ----- */

const floor = (c: Ctx, ox: number, alt: boolean) => {
  const base = alt ? '#c79a66' : '#d4a873'
  rect(c, ox, 0, TILE, TILE, base)
  // 마루 결
  for (let y = 0; y < TILE; y += 4) {
    rect(c, ox, y, TILE, 1, '#b98d5c')
    for (let x = 0; x < TILE; x++) if (hash(x, y, 5) > 0.9) rect(c, ox + x, y + 1, 1, 2, '#e0b887')
  }
  rect(c, ox + (alt ? 8 : 0), 0, 1, TILE, '#b98d5c')
}

const rug = (c: Ctx, ox: number) => {
  rect(c, ox, 0, TILE, TILE, '#7a5ca8')
  rect(c, ox + 2, 2, 12, 12, '#9472c4')
  rect(c, ox + 5, 5, 6, 6, '#b795e0')
}

const wall = (c: Ctx, ox: number) => {
  rect(c, ox, 0, TILE, TILE, PAL.plaster)
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) if (hash(x, y, 31) > 0.93) rect(c, ox + x, y, 1, 1, '#d8cbb0')
  rect(c, ox, 0, TILE, 2, '#c4b89c')
}

const wallTop = (c: Ctx, ox: number) => {
  rect(c, ox, 0, TILE, TILE, '#8c6f52')
  rect(c, ox, TILE - 4, TILE, 4, '#6f573f')
  rect(c, ox, 0, TILE, 2, '#a3866a')
}

const mat = (c: Ctx, ox: number) => {
  rect(c, ox, 0, TILE, TILE, '#b98d5c')
  rect(c, ox + 1, 4, 14, 9, '#8a5c3a')
  rect(c, ox + 3, 6, 10, 5, '#a86f45')
}

/* ---------------- 아틀라스 생성 ---------------- */

let atlas: HTMLCanvasElement | null = null

export const getAtlas = (): HTMLCanvasElement => {
  if (atlas) return atlas
  const { canvas, ctx } = makeCanvas(TILE * TILE_COUNT, TILE)

  grass(ctx, T.GRASS * TILE, 1)
  grass(ctx, T.GRASS2 * TILE, 2)
  grass(ctx, T.GRASS_TUFT * TILE, 3, undefined, true)
  grass(ctx, T.GRASS_FLOWER * TILE, 4, PAL.flowerA)
  path(ctx, T.PATH * TILE, 5)
  path(ctx, T.PATH2 * TILE, 6)
  path(ctx, T.PATH_WORN * TILE, 7, true)
  stone(ctx, T.STONE * TILE)
  water(ctx, T.WATER * TILE, 0)
  water(ctx, T.WATER2 * TILE, 2)
  shore(ctx, T.SHORE * TILE)
  bridge(ctx, T.BRIDGE * TILE)
  hedge(ctx, T.HEDGE * TILE)
  floor(ctx, T.FLOOR * TILE, false)
  floor(ctx, T.FLOOR2 * TILE, true)
  rug(ctx, T.RUG * TILE)
  wall(ctx, T.WALL * TILE)
  wallTop(ctx, T.WALL_TOP * TILE)
  mat(ctx, T.MAT * TILE)

  atlas = canvas
  return atlas
}
