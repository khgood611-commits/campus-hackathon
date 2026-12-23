/**
 * 타일로 방을 조립한다.
 *
 * 디자인 리소스의 '가구 요소' 시트는 4x4 칸이고, 좌상단 두 칸이 바닥 타일,
 * 나머지가 벽과 가구다. 전부 2:1 아이소메트릭으로 그려져 있어서
 * 가로 1/2 · 세로 1/4 간격으로 놓으면 이음매 없이 이어진다.
 *
 * 조립 결과는 오프스크린 캔버스 한 장이라, 방 안 렌더링은 일러스트 배경을 쓸 때와
 * 똑같이 동작한다. 충돌·상호작용 좌표도 그대로 비율 좌표를 쓴다.
 */

export type Theme = 'modern' | 'fantasy' | 'steam' | 'cyber' | 'sf'

/** 시트 칸 번호 — 좌상단부터 가로로 0..15 */
export const TILE = {
  FLOOR_A: 0,
  FLOOR_B: 1,
  WALL_A: 2,
  STAIR: 3,
  WALL_B: 4,
  TREE: 5,
  LAMP: 6,
  PLANTER: 7,
  MONUMENT: 8,
  TABLE_SET: 9,
  BENCH: 10,
  DESK: 11,
  RACK: 12,
  BIN: 13,
  BOARD: 14,
  LAPTOP: 15,
} as const

export interface Prop {
  /** 시트 칸 번호 */
  i: number
  /** 격자 좌표 */
  gx: number
  gy: number
  /** 바닥에서 띄울 픽셀 (벽에 거는 물건) */
  lift?: number
}

export interface TileRoom {
  canvas: HTMLCanvasElement
  ratio: number
  /** 격자 좌표 -> 배경 비율 좌표 (타일 윗면 중심) */
  cellToNorm: (gx: number, gy: number) => { x: number; y: number }
}

const cache = new Map<string, HTMLImageElement>()

const loadTile = (theme: Theme, i: number): Promise<HTMLImageElement> => {
  const key = `${theme}/${i}`
  const hit = cache.get(key)
  if (hit) return Promise.resolve(hit)
  return new Promise((res, rej) => {
    const img = new Image()
    img.onload = () => {
      cache.set(key, img)
      res(img)
    }
    img.onerror = rej
    img.src = `/tiles/${theme}/${String(i).padStart(2, '0')}.webp`
  })
}

export interface RoomPlan {
  theme: Theme
  cols: number
  rows: number
  /** 바닥을 두 종류로 섞을 때 쓰는 판정 */
  floorAt?: (gx: number, gy: number) => number
  props: Prop[]
  /** 뒤쪽 두 변에 세울 벽 타일. 없으면 벽 없는 야외가 된다 */
  walls?: { back: number; side: number }
  /** 배경색 (타일 바깥) */
  backdrop: string
}

/**
 * 방 한 칸을 그려 캔버스로 돌려준다.
 * 뒤에서 앞으로(격자 합이 작은 것부터) 그려야 앞의 가구가 뒤를 가린다.
 */
export const buildTileRoom = async (plan: RoomPlan): Promise<TileRoom> => {
  const used = new Set<number>([
    TILE.FLOOR_A,
    TILE.FLOOR_B,
    ...plan.props.map((p) => p.i),
    ...(plan.walls ? [plan.walls.back, plan.walls.side] : []),
  ])
  const imgs = new Map<number, HTMLImageElement>()
  await Promise.all(
    [...used].map(async (i) => {
      imgs.set(i, await loadTile(plan.theme, i))
    }),
  )

  const floor = imgs.get(TILE.FLOOR_A)!
  const TW = floor.width
  const SX = TW / 2
  const SY = TW / 4

  // 격자 전체가 들어갈 크기 + 가구가 위로 솟는 여유
  const spanX = (plan.cols + plan.rows) * SX
  const spanY = (plan.cols + plan.rows) * SY
  const headroom = Math.round(TW * 1.1)
  const pad = Math.round(TW * 0.25)

  const W = Math.round(spanX + pad * 2)
  const H = Math.round(spanY + headroom + floor.height + pad)

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d')!
  c.imageSmoothingEnabled = true

  c.fillStyle = plan.backdrop
  c.fillRect(0, 0, W, H)

  // 격자 원점 — (0,0) 타일의 좌상단
  const ox = pad + plan.rows * SX - TW / 2
  const oy = headroom

  const at = (gx: number, gy: number) => ({
    x: ox + (gx - gy) * SX,
    y: oy + (gx + gy) * SY,
  })

  // 바닥
  for (let gy = 0; gy < plan.rows; gy++)
    for (let gx = 0; gx < plan.cols; gx++) {
      const t = imgs.get(plan.floorAt ? plan.floorAt(gx, gy) : TILE.FLOOR_A)!
      const p = at(gx, gy)
      c.drawImage(t, Math.round(p.x + (TW - t.width) / 2), Math.round(p.y))
    }

  // 뒤쪽 두 변의 벽 — 바닥보다 먼저, 뒤에서 앞으로 세운다
  if (plan.walls) {
    const back = imgs.get(plan.walls.back)
    const side = imgs.get(plan.walls.side)
    const line: { t: HTMLImageElement; gx: number; gy: number }[] = []
    if (back) for (let gx = 0; gx < plan.cols; gx++) line.push({ t: back, gx, gy: -1 })
    if (side) for (let gy = 0; gy < plan.rows; gy++) line.push({ t: side, gx: -1, gy })
    for (const w of line.sort((a, b) => a.gx + a.gy - (b.gx + b.gy))) {
      const p = at(w.gx, w.gy)
      c.drawImage(
        w.t,
        Math.round(p.x + TW / 2 - w.t.width / 2),
        Math.round(p.y + SY * 2 - w.t.height),
      )
    }
  }

  // 가구 — 뒤에서 앞으로
  for (const prop of [...plan.props].sort((a, b) => a.gx + a.gy - (b.gx + b.gy))) {
    const t = imgs.get(prop.i)
    if (!t) continue
    const p = at(prop.gx, prop.gy)
    // 타일 윗면 중앙에 발을 맞춘다
    const x = p.x + TW / 2 - t.width / 2
    const y = p.y + SY * 2 - t.height - (prop.lift ?? 0)
    c.drawImage(t, Math.round(x), Math.round(y))
  }

  const cellToNorm = (gx: number, gy: number) => {
    const p = at(gx, gy)
    return { x: (p.x + TW / 2) / W, y: (p.y + SY * 2) / H }
  }

  return { canvas, ratio: W / H, cellToNorm }
}
