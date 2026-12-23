/**
 * 봄섬 — 지형 생성.
 *
 * TeamFit-Walk 프로토타입의 섬 생성 코드를 그대로 가져와 모듈로 나눴다.
 * 지형·다리·수풀·나무·건물은 한 번 그려서 오프스크린 캔버스에 구워두고,
 * 캐릭터보다 앞뒤로 겹쳐야 하는 것(나무·건물·가로등)만 sprites 로 따로 빼서
 * 매 프레임 깊이 순으로 다시 그린다.
 */

export const W = 520
export const H = 552

export const GRASS = '#98c952'
export const WATER = '#2dbac2'
export const INK = '#372942'

export type Box = [number, number, number, number]
export type Sprite = [depth: number, render: (c: Ctx) => void, tx?: number]
type Ctx = CanvasRenderingContext2D

/** 건물 = 기능 하나. id 로 UI 패널이 결정된다. */
export interface Place {
  x: number
  y: number
  name: string
  roof: string
  id: string
  desc: string
}

/* ---------------- 지형 판정 ---------------- */

/** 땅인가 — 위/아래 두 섬을 타원으로 잡고 가장자리를 물결지게 한다 */
export const land = (x: number, y: number): boolean => {
  if (y > 325 && y < 395) return false // 두 섬 사이 물길
  const m = y < 330 ? 252 : 458
  return (
    ((x - 260) / (y < 330 ? 224 : 173)) ** 2 + ((y - m) / (y < 330 ? 176 : 70)) ** 2 <
    1 + 0.035 * Math.sin(y * 0.22) + 0.03 * Math.cos(x * 0.18)
  )
}

export const bridge = (x: number, y: number): boolean => Math.abs(x - 260) < 20 && y >= 308 && y <= 413

export const road = (x: number, y: number): boolean =>
  (Math.abs(x - 260) < 21 && y > 160 && y < 490) ||
  (y > 201 && y < 235 && x > 124 && x < 396) ||
  (Math.abs(y - 450) < 14 && Math.abs(x - 260) < 84)

/* ---------------- 그리기 도구 ---------------- */

let seed = 614
const rnd = (n: number) => (((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * n) | 0
const pick = <T>(a: T[]): T => a[rnd(a.length)]

const R = (c: Ctx, x: number, y: number, w: number, h: number, col: string) => {
  c.fillStyle = col
  c.fillRect(Math.round(x), Math.round(y), w, h)
}

/** 타원 — 가로 반지름 w, 세로 반지름 h */
const D = (c: Ctx, x: number, y: number, w: number, h: number, col: string) => {
  for (let k = -h; k <= h; k++) {
    const l = Math.round(w * Math.sqrt(1 - (k * k) / h / h))
    R(c, x - l, y + k, 2 * l + 1, 1, col)
  }
}

export { R as rect, D as ellipse }

/**
 * 스프라이트를 한 번만 그려서 캔버스에 구워둔다.
 *
 * 원본은 나무 render 함수 안에서 매 프레임 rnd() 로 잎을 다시 뿌려서
 * 나뭇잎이 계속 떨렸다. 한 번 구워두면 멈추고, 매 프레임 비용도 drawImage 한 번으로 준다.
 */
const bake = (
  x0: number,
  y0: number,
  w: number,
  h: number,
  draw: (c: Ctx) => void,
): ((c: Ctx) => void) => {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  const cc = cv.getContext('2d')!
  cc.imageSmoothingEnabled = false
  cc.translate(-x0, -y0)
  draw(cc)
  return (c: Ctx) => c.drawImage(cv, x0, y0)
}

/** 수풀 — 벚꽃(pink)과 일반 잎을 같은 틀로 그린다 */
const bush = (c: Ctx, x: number, y: number, pink: boolean, size: number) => {
  const a = pink
    ? ['#742f54', '#af3962', '#dd4e72', '#fc7890', '#ffacaa']
    : ['#195251', '#267052', '#439552', '#71b750', '#afda5f']
  D(c, x, y, size, Math.floor(size * 0.73), a[0])
  for (let i = 0; i < 40; i++) {
    const t = i * 2.4
    const r = Math.sqrt(rnd(100) / 100) * size * 0.9
    const X = Math.floor(x + Math.cos(t) * r)
    const Y = Math.floor(y + Math.sin(t) * r * 0.64)
    const s = 3 + rnd(Math.ceil(size * 0.3))
    const j = Math.min(3, Math.max(1, 2 + Math.round(((y - Y) * 2) / size)))
    D(c, X, Y, s, s - 1, a[j])
    D(c, X - 1, Y - 2, s - 1, s - 2, a[j + 1])
    R(c, X - 3, Y - s, 3, 2, a[4])
  }
}

/* ---------------- 세계 ---------------- */

export interface World {
  map: HTMLCanvasElement
  boxes: Box[]
  sprites: Sprite[]
  places: Place[]
}

/** 건물 배치 — 회의 요약에서 나온 기능들을 건물 하나씩에 대응시켰다 */
export const PLACES: Place[] = [
  { x: 137, y: 201, name: '자료실', roof: '#21888e', id: 'files', desc: '결과물을 한곳에 올리고 각자 받아가요.' },
  { x: 260, y: 176, name: '회의실', roof: '#b04460', id: 'hall', desc: '팀 토론과 역할 합의가 이뤄지는 곳이에요.' },
  { x: 383, y: 201, name: '발표관', roof: '#655092', id: 'deck', desc: '모두가 기피하는 PPT와 발표를 나눠 맡는 곳이에요.' },
  { x: 150, y: 300, name: '작업실', roof: '#2f7d55', id: 'studio', desc: '대주제 · 소주제 · 세부 작업과 진척도를 관리해요.' },
  { x: 175, y: 500, name: '내 방', roof: '#7a5ca8', id: 'room', desc: '레벨과 해금, 캐릭터 꾸미기.' },
  { x: 345, y: 500, name: '기록관', roof: '#b58b3c', id: 'gallery', desc: '완주한 프로젝트의 트로피가 모이는 곳이에요.' },
]

export const buildWorld = (): World => {
  seed = 614
  const map = document.createElement('canvas')
  map.width = W
  map.height = H
  const c = map.getContext('2d')!
  c.imageSmoothingEnabled = false

  const boxes: Box[] = []
  const sprites: Sprite[] = []

  /* 바다 + 잔물결 */
  R(c, 0, 0, W, H, WATER)
  for (let i = 0; i < 4600; i++)
    R(c, rnd(W), rnd(H), 2 + rnd(10), 1, pick(['#52d3cc', '#28acba', '#29b6bc']))

  /* 섬 단면 — 흙·바위층을 쌓고 그 위에 잔디와 길 */
  for (let y = 0; y < H; y += 3)
    for (let x = 0; x < W; x += 3) {
      if (land(x, y + 9)) R(c, x - 5, y + 13, 13, 12, '#168990')
      if (!land(x, y)) continue
      R(c, x - 6, y + 17, 15, 9, '#257585')
      R(c, x - 3, y + 10, 9, 9, pick(['#9e6251', '#ab7155', '#75515b']))
      R(c, x - 2, y + 4, 7, 7, '#407647')
      R(c, x, y, 4, 5, road(x, y) ? '#f8d680' : GRASS)
    }

  /* 풀결 · 길 자갈 · 들꽃 */
  for (let i = 0; i < 9800; i++) {
    const x = rnd(W)
    const y = rnd(H)
    if (!land(x, y)) continue
    if (road(x, y)) {
      R(c, x, y, 2 + rnd(7), 1 + rnd(3), pick(['#f2bd73', '#ffeb9f', '#ffde8a']))
      continue
    }
    R(c, x, y, 1 + rnd(3), 1 + rnd(2), pick(['#b2dc58', '#87be47', '#aed653', '#70ac46']))
    if (rnd(25) === 0) {
      R(c, x, y, 1, 4, '#52954a')
      R(c, x - 1, y, 4, 2, pick(['#fffce0', '#ff9e89', '#ffdc56']))
      R(c, x, y - 1, 2, 2, '#fff7b1')
    }
  }

  /* 다리 */
  for (let i = 0; i < 18; i++) {
    const y = 309 + i * 6
    R(c, 237, y, 47, 7, '#683f48')
    R(c, 237, y, 47, 5, pick(['#e5a45a', '#efb664', '#c98349']))
    R(c, 238, y, 44, 1, '#ffcf81')
    R(c, 241 + rnd(24), y + 3, 10, 1, '#b97345')
  }
  for (const x of [236, 280]) {
    R(c, x, 303, 4, 106, '#875047')
    R(c, x, 303, 3, 99, '#ffc577')
    for (let y = 302; y < 416; y += 25) {
      R(c, x - 2, y, 8, 12, '#643943')
      R(c, x - 2, y, 8, 5, '#e79655')
      R(c, x, y + 1, 4, 2, '#ffd897')
    }
  }

  /* 나무 */
  const tree = (x: number, y: number, pink = true, s = 25) => {
    boxes.push([x - 8, y - 8, x + 8, y + 4])
    D(c, x + 4, y, 24, 8, '#61984a')
    sprites.push([
      y,
      bake(x - 42, y - 74, 84, 84, (g) => {
        R(g, x - 5, y - 34, 11, 35, '#553749')
        R(g, x - 4, y - 25, 4, 25, '#a85c43')
        R(g, x - 8, y - 3, 15, 4, '#72404a')
        bush(g, x, y - 39, pink, s)
        bush(g, x - 12, y - 30, pink, 14)
        bush(g, x + 12, y - 32, pink, 14)
        bush(g, x - 2, y - 49, pink, 17)
      }),
      x,
    ])
  }

  const treeSpots: [number, number, boolean?][] = [
    [71, 211], [93, 161, false], [185, 153], [327, 148], [442, 187], [464, 246, false],
    [74, 279, false], [199, 296], [321, 297], [402, 318, false], [423, 274],
    // 아래 섬 — 건물 자리를 피해 다시 배치했다
    [118, 468, false], [255, 528], [408, 468, false],
  ]
  for (const [x, y, pink] of treeSpots) tree(x, y, pink ?? true)

  /* 건물 */
  for (const p of PLACES) {
    const { x, y, roof } = p
    boxes.push([x - 38, y - 76, x + 38, y])
    D(c, x + 5, y, 48, 10, '#658746')
    if (x !== 260) R(c, x - 14, y, 28, 23, '#ffda89') // 문 앞 돌바닥
    sprites.push([
      y,
      bake(x - 48, y - 86, 96, 94, (g) => {
        R(g, x - 36, y - 54, 72, 54, INK)
        R(g, x - 33, y - 52, 66, 49, '#f8d591')
        R(g, x - 33, y - 42, 66, 10, '#c5805c')
        R(g, x - 33, y - 8, 66, 6, '#b9614d')
        R(g, x + 18, y - 80, 10, 32, INK)
        R(g, x + 16, y - 81, 14, 5, '#fd9e60')
        for (let i = -1; i <= 1; i += 2) {
          const X = x + 22 * i
          R(g, X - 7, y - 28, 14, 18, INK)
          R(g, X - 5, y - 26, 10, 13, '#ffb952')
          R(g, X - 5, y - 26, 9, 5, '#fff6a7')
          R(g, X - 1, y - 26, 2, 13, '#9b5046')
          R(g, X - 8, y - 12, 16, 3, '#fff0b5')
          R(g, x + i * 31 - 2, y - 38, 4, 36, '#884642')
        }
        D(g, x, y - 20, 9, 9, INK)
        R(g, x - 9, y - 20, 19, 20, INK)
        D(g, x, y - 19, 7, 7, roof)
        R(g, x - 7, y - 19, 15, 18, roof)
        R(g, x + 4, y - 11, 2, 3, '#ffe59c')
        R(g, x - 12, y - 1, 25, 4, '#edb666')
        for (let k = 0; k < 10; k++) {
          const w = 29 + Math.floor(k * 1.55)
          const Y = y - 80 + k * 4
          R(g, x - w - 2, Y, 2 * w + 4, 8, INK)
          R(g, x - w, Y, 2 * w, 5, roof)
          for (let j = -w; j < w - 5; j += 7) {
            R(g, x + j, Y, 6, 1, '#ffbb8a')
            R(g, x + j + 4, Y + 1, 2, 3, '#41214e55')
          }
        }
        R(g, x - 44, y - 39, 88, 3, '#ffbc68')
        R(g, x - 30, y - 81, 60, 3, '#ffad60')
        for (let i = 0; i < 21; i++) {
          const w = i
          R(g, x - w - 2, y - 65 + i, 2 * w + 5, 4, INK)
          R(g, x - w, y - 64 + i, w * 2 + 1, 3, '#ffda92')
        }
        D(g, x, y - 50, 6, 6, INK)
        D(g, x, y - 50, 4, 4, '#fff2a5')
        R(g, x, y - 54, 1, 5, roof)
        R(g, x, y - 50, 3, 1, roof)
      }),
    ])
  }

  /* 가로등 */
  for (const [x, y] of [
    [211, 238], [309, 238], [218, 185], [302, 185],
    [227, 433], [293, 433], [170, 199], [350, 198],
  ] as [number, number][]) {
    boxes.push([x - 4, y - 4, x + 4, y + 3])
    sprites.push([
      y,
      bake(x - 8, y - 33, 16, 38, (g) => {
        R(g, x - 2, y - 23, 4, 24, INK)
        R(g, x - 5, y - 27, 10, 11, INK)
        R(g, x - 3, y - 25, 6, 7, '#ffdb78')
        R(g, x - 1, y - 25, 2, 5, '#ffffd1')
        R(g, x - 6, y - 28, 12, 2, '#8c4450')
        R(g, x - 3, y - 31, 6, 3, INK)
      }),
    ])
  }

  /* 덤불 */
  for (const [x, y] of [
    [184, 248], [338, 247], [168, 274], [353, 278], [98, 226], [405, 225],
    [240, 440], [280, 440], [120, 430], [400, 430],
  ] as [number, number][]) {
    bush(c, x, y, false, 10)
    boxes.push([x - 8, y - 7, x + 8, y + 6])
  }

  return { map, boxes, sprites, places: PLACES }
}
