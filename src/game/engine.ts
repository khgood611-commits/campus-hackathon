import {
  H,
  W,
  WATER,
  bridge,
  buildWorld,
  ellipse as D,
  land,
  rect as R,
  type Box,
  type Place,
  type Sprite,
} from './world'
import { drawActor } from './actor'
import { myLook } from '../state/progress'
import { memberById, state, subProgress } from '../state/store'
import type { RoleKey } from '../state/types'

/**
 * 봄섬 게임 루프.
 *
 * 조작은 세 가지를 모두 받는다 — 키보드(WASD/방향키), 드래그 조이스틱,
 * 그리고 길을 탭하면 BFS 로 경로를 찾아 걸어간다(모바일에서 가장 편하다).
 */

type Ctx = CanvasRenderingContext2D

/** 건물별로 보여줄 진척도 — 해당 역할의 소주제 평균 */
const PLACE_ROLES: Record<string, RoleKey[]> = {
  files: ['planning'],
  hall: ['pm'],
  deck: ['deck', 'present'],
  studio: ['frontend', 'backend', 'design'],
}

export interface Game {
  canvas: HTMLCanvasElement
  /** 건물 안으로 들어갔을 때 섬을 멈추고 감춘다 */
  setHidden: (v: boolean) => void
  /** 건물 앞에 섰을 때 / 벗어났을 때 */
  onNear: (fn: (p: Place | null) => void) => void
  /** 바깥에서 '열기'를 눌렀을 때 쓰라고 현재 대상을 알려준다 */
  current: () => Place | null
  /** 패널이 열려 있는 동안은 조작을 멈춘다 */
  setPaused: (v: boolean) => void
  recenter: () => void
  destroy: () => void
}

interface Npc {
  id: string
  x: number
  y: number
  /** 그림이 한 벌뿐이라 팀원은 색조로 구분한다 */
  tint: string
  faceLeft: boolean
  moving: boolean
  phase: number
  tx: number
  ty: number
  wait: number
}

export const createGame = (mount: HTMLElement): Game => {
  const canvas = document.createElement('canvas')
  canvas.className = 'game-canvas'
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  mount.appendChild(canvas)

  // 글자 전용 레이어.
  // 아래 캔버스는 저해상도로 그린 뒤 픽셀 확대를 하기 때문에, 거기에 한글을 그리면
  // 자음·모음이 1~2픽셀로 뭉개진 채 확대돼 깨져 보인다. 이름표만 화면 해상도
  // 그대로인 레이어에 따로 그린다.
  const tagCanvas = document.createElement('canvas')
  tagCanvas.className = 'tag-canvas'
  const tctx = tagCanvas.getContext('2d')!
  mount.appendChild(tagCanvas)

  const world = buildWorld()
  const { map, boxes, sprites, places } = world

  let x = 260
  let y = 250
  let camX = 0
  let camY = 0
  let zoom = 2
  let t = 0
  let last = 0
  let faceLeft = false
  let animT = 0
  let moving = false
  let paused = false

  let path: [number, number][] = []
  let drag: { id: number; a: number; b: number; u: number; w: number; active: boolean } | null = null
  const keys: Record<string, 1> = {}

  let near: Place | null = null
  const nearListeners: ((p: Place | null) => void)[] = []

  /* ---------------- 충돌 ---------------- */

  const hitsBox = (a: number, b: number) =>
    boxes.some(([l, u, r, d]: Box) => a >= l - 3 && a <= r + 3 && b >= u - 2 && b <= d + 2)

  const ok = (a: number, b: number): boolean =>
    (bridge(a, b) || (land(a, b) && land(a - 5, b) && land(a + 5, b) && land(a, b + 5) && land(a, b - 4))) &&
    !hitsBox(a, b)

  /* ---------------- 길찾기 ---------------- */

  /** 4px 격자 위에서 너비 우선 탐색. 건물을 누르면 문 앞으로 보정한다. */
  const route = (a: number, b: number) => {
    const door = places.find((p) => Math.abs(p.x - a) < 44 && b >= p.y - 90 && b < p.y + 8)
    if (door) {
      a = door.x
      b = door.y + 12
    }
    const start = Math.round(y / 4) * W + Math.round(x / 4)
    const q = [start]
    const prev = new Map<number, number>([[start, -1]])
    let best = start
    let dist = Infinity

    for (let k = 0; k < q.length; k++) {
      const z = q[k]
      const X = (z % W) * 4
      const Y = Math.floor(z / W) * 4
      const d = (X - a) ** 2 + (Y - b) ** 2
      if (d < dist) {
        dist = d
        best = z
        if (d <= 8) break
      }
      for (const j of [1, -1, W, -W]) {
        const h = z + j
        if (!prev.has(h) && ok((h % W) * 4, Math.floor(h / W) * 4)) {
          prev.set(h, z)
          q.push(h)
        }
      }
    }

    path = []
    while (best !== start) {
      path.push([(best % W) * 4, Math.floor(best / W) * 4])
      best = prev.get(best)!
    }
  }

  /* ---------------- 입력 ---------------- */

  const stop = () => {
    for (const k of Object.keys(keys)) delete keys[k]
    drag = null
    path = []
  }

  const typingIn = (e: Event) => {
    const el = e.target as HTMLElement | null
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (paused || typingIn(e)) return
    const k = e.key.toLowerCase()
    if (['w', 'a', 's', 'd', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) {
      e.preventDefault()
      keys[k] = 1
      path = []
    }
  }
  const onKeyUp = (e: KeyboardEvent) => delete keys[e.key.toLowerCase()]
  addEventListener('keydown', onKeyDown)
  addEventListener('keyup', onKeyUp)
  addEventListener('blur', stop)

  canvas.onpointerdown = (e) => {
    if (paused) return
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, a: e.clientX, b: e.clientY, u: 0, w: 0, active: false }
    path = []
  }
  canvas.onpointermove = (e) => {
    if (drag && drag.id === e.pointerId) {
      drag.u = e.clientX - drag.a
      drag.w = e.clientY - drag.b
      if (Math.hypot(drag.u, drag.w) > 9) drag.active = true
    }
  }
  canvas.onpointerup = (e) => {
    if (drag && drag.id === e.pointerId) {
      // 끌지 않고 톡 눌렀으면 그 지점으로 길을 찾아 걸어간다
      if (!drag.active)
        route(camX + (drag.a * canvas.width) / innerWidth, camY + (drag.b * canvas.height) / innerHeight)
      drag = null
    }
  }
  canvas.onpointercancel = () => {
    drag = null
  }

  /* ---------------- 화면 ---------------- */

  let dpr = 1

  const resize = () => {
    zoom = Math.max(1.3, Math.min(innerWidth / 244, innerHeight / 240, 4.3))
    canvas.width = Math.ceil(innerWidth / zoom)
    canvas.height = Math.ceil(innerHeight / zoom)
    ctx.imageSmoothingEnabled = false

    dpr = Math.min(devicePixelRatio || 1, 2)
    tagCanvas.width = Math.ceil(innerWidth * dpr)
    tagCanvas.height = Math.ceil(innerHeight * dpr)
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  resize()
  addEventListener('resize', resize)

  /* ---------------- 팀원 ---------------- */

  const npcs: Npc[] = state.members
    .filter((m) => !m.isMe)
    .map((m, i) => ({
      id: m.id,
      x: 230 + i * 30,
      y: 258 + (i % 2) * 26,
      tint: m.avatarColor,
      faceLeft: false,
      moving: false,
      phase: Math.random() * 6,
      tx: 230 + i * 30,
      ty: 258,
      wait: Math.random() * 3,
    }))

  const stepNpcs = (dt: number) => {
    for (const n of npcs) {
      n.wait -= dt
      const dx = n.tx - n.x
      const dy = n.ty - n.y
      const len = Math.hypot(dx, dy)

      if (len < 3) {
        n.moving = false
        n.phase += dt
        if (n.wait <= 0) {
          // 다음 목적지를 근처에서 고른다 (땅 위인지 확인)
          for (let k = 0; k < 8; k++) {
            const cx = n.x + (Math.random() - 0.5) * 120
            const cy = n.y + (Math.random() - 0.5) * 90
            if (ok(cx, cy)) {
              n.tx = cx
              n.ty = cy
              break
            }
          }
          n.wait = 2 + Math.random() * 4
        }
        continue
      }

      const step = dt * 34
      const vx = (dx / len) * step
      const vy = (dy / len) * step
      if (ok(n.x + vx, n.y)) n.x += vx
      else n.tx = n.x
      if (ok(n.x, n.y + vy)) n.y += vy
      else n.ty = n.y
      n.moving = true
      n.phase += dt
      if (Math.abs(dx) > Math.abs(dy)) n.faceLeft = dx < 0
    }
  }

  /* ---------------- 이동 ---------------- */

  const move = (dt: number) => {
    let u = (keys.d || keys.arrowright || 0) - (keys.a || keys.arrowleft || 0)
    let w = (keys.s || keys.arrowdown || 0) - (keys.w || keys.arrowup || 0)
    if (drag?.active) {
      u = drag.u
      w = drag.w
      if (Math.hypot(u, w) < 7) u = w = 0
    }

    const step = dt * 62
    moving = false

    if (path.length) {
      const [a, b] = path[path.length - 1]
      u = a - x
      w = b - y
      const n = Math.hypot(u, w)
      if (n <= step) {
        x = a
        y = b
        path.pop()
      } else {
        x += (u / n) * step
        y += (w / n) * step
      }
      moving = true
    } else if (u || w) {
      const n = Math.hypot(u, w)
      const dx = (u / n) * step
      const dy = (w / n) * step
      if (ok(x + dx, y)) {
        x += dx
        moving = true
      }
      if (ok(x, y + dy)) {
        y += dy
        moving = true
      }
    }

    if (moving && Math.abs(u) > Math.abs(w)) faceLeft = u < 0
    animT += dt

    const hit = places.find((p) => Math.abs(p.x - x) < 25 && y >= p.y && y - p.y < 29) ?? null
    if (hit !== near) {
      near = hit
      for (const fn of nearListeners) fn(near)
    }
  }

  /* ---------------- 이름표 ---------------- */

  /** 월드 좌표 -> 화면 CSS 픽셀 */
  const toScreen = (wx: number, wy: number) => ({
    x: (wx - camX) * (innerWidth / canvas.width),
    y: (wy - camY) * (innerHeight / canvas.height),
  })

  const roundRect = (c: Ctx, x: number, y: number, w: number, h: number, r: number) => {
    c.beginPath()
    c.moveTo(x + r, y)
    c.arcTo(x + w, y, x + w, y + h, r)
    c.arcTo(x + w, y + h, x, y + h, r)
    c.arcTo(x, y + h, x, y, r)
    c.arcTo(x, y, x + w, y, r)
    c.closePath()
  }

  /** 이름표 — 확대되지 않는 레이어에 그려야 한글이 깨지지 않는다 */
  const tag = (wx: number, wy: number, text: string, color = '#fff7d8', size = 10) => {
    const { x, y } = toScreen(wx, wy)
    if (x < -120 || y < -40 || x > innerWidth + 120 || y > innerHeight + 40) return
    tctx.font = `600 ${size}px system-ui, sans-serif`
    tctx.textAlign = 'center'
    tctx.textBaseline = 'middle'
    const w = tctx.measureText(text).width + 12
    const h = size + 8
    tctx.fillStyle = '#372942e6'
    roundRect(tctx, x - w / 2, y - h / 2, w, h, h / 2)
    tctx.fill()
    tctx.fillStyle = color
    tctx.fillText(text, x, y + 0.5)
  }

  /** 건물 이름표 아래 진척도 바 */
  const placeBar = (p: Place) => {
    const roles = PLACE_ROLES[p.id]
    if (!roles) return
    const subs = state.project.topics.flatMap((tp) => tp.subs).filter((s) => roles.includes(s.role))
    if (!subs.length) return
    const v = subs.reduce((a, s) => a + subProgress(s.id), 0) / subs.length
    const { x, y } = toScreen(p.x, p.y - 60)
    if (x < -120 || x > innerWidth + 120) return

    const w = 52
    const hh = 9
    tctx.fillStyle = '#372942e6'
    roundRect(tctx, x - w / 2, y - hh / 2, w, hh, hh / 2)
    tctx.fill()
    tctx.fillStyle = p.roof
    roundRect(tctx, x - w / 2 + 2, y - hh / 2 + 2, Math.max(3, (w - 4) * v), hh - 4, 2)
    tctx.fill()

    tctx.font = '600 9px system-ui, sans-serif'
    tctx.textAlign = 'center'
    tctx.textBaseline = 'middle'
    tctx.fillStyle = '#fff7d8'
    tctx.fillText(`${Math.round(v * 100)}%`, x, y + 12)
  }

  /* ---------------- 꽃잎 ---------------- */

  const petals = Array.from({ length: 100 }, () => [
    Math.random() * W,
    Math.random() * H,
    Math.random() * 10,
  ]) as [number, number, number][]

  /* ---------------- 루프 ---------------- */

  let raf = 0

  const draw = (ms: number) => {
    const dt = Math.min(0.033, (ms - last) / 1000)
    last = ms
    t += dt
    if (!paused) {
      move(dt)
      stepNpcs(dt)
    }

    camX = Math.round(x - canvas.width / 2)
    camY = Math.round(y - canvas.height * 0.56)

    const c = ctx
    c.save()
    c.translate(-camX, -camY)
    R(c, camX, camY, canvas.width, canvas.height, WATER)
    c.drawImage(map, 0, 0)

    // 물 반짝임
    for (let i = 0; i < 260; i++) {
      const a = (i * 183) % W
      const b = (i * 71) % H
      if (!land(a, b) && !bridge(a, b) && !land(a, b - 21))
        R(c, a + Math.sin(i + t) * 4, b, 2 + Math.round(2 * Math.sin(t * 2 + i)), 1, '#9ef5df')
    }

    // 목적지 표시
    if (path.length) {
      const [a, b] = path[0]
      D(c, a, b, 6, 3, '#db735b')
      D(c, a, b, 4, 2, '#fffad6')
    }

    // 깊이 정렬 — 플레이어와 팀원도 같은 목록에 넣는다
    const CH = 34
    const frame: Sprite[] = [
      ...sprites,
      [
        y,
        (g: Ctx) =>
          drawActor(g, {
            motion: moving ? 'walk' : 'idle',
            time: animT,
            x,
            y,
            height: CH,
            faceLeft,
            pixel: true,
            tint: myLook.tint ?? undefined,
          }),
        x,
      ],
      ...npcs.map(
        (n) =>
          [
            n.y,
            (g: Ctx) =>
              drawActor(g, {
                motion: n.moving ? 'walk' : 'idle',
                time: n.phase,
                x: n.x,
                y: n.y,
                height: CH,
                faceLeft: n.faceLeft,
                pixel: true,
                tint: n.tint,
              }),
            n.x,
          ] as Sprite,
      ),
    ]
    frame.sort((a, b) => a[0] - b[0])
    for (const [depth, render, tx] of frame) {
      // 캐릭터가 나무·건물 뒤로 들어가면 가려주되 비쳐 보이게
      c.globalAlpha = tx !== undefined && Math.abs(tx - x) < 31 && depth > y && depth - y < 67 ? 0.45 : 1
      render(c)
      c.globalAlpha = 1
    }

    // 꽃잎
    for (const [a, b, k] of petals) {
      const X = (a + t * (4 + k) + Math.sin(t + k) * 6) % W
      const Y = (b + t * (10 + k)) % H
      R(c, X, Y, 3, 1, '#ff92a9')
      R(c, X + 1, Y - 1, 2, 1, '#ffe1cb')
    }

    // 드래그 조이스틱
    if (drag?.active) {
      const a = camX + (drag.a * canvas.width) / innerWidth
      const b = camY + (drag.b * canvas.height) / innerHeight
      const n = Math.max(34, Math.hypot(drag.u, drag.w))
      D(c, a, b, 15, 15, '#2b254d70')
      D(c, a + (drag.u / n) * 11, b + (drag.w / n) * 11, 6, 6, '#fff8de')
    }

    c.restore()

    /* 글자 레이어 — 확대 없이 화면 해상도 그대로 그린다 */
    tctx.clearRect(0, 0, innerWidth, innerHeight)
    for (const p of places) {
      tag(p.x, p.y - 74, p.name, '#fff7d8', 11)
      placeBar(p)
    }
    for (const n of npcs) {
      const m = memberById(n.id)
      if (!m) continue
      tag(n.x, n.y - 36, m.name, m.avatarColor, 10)
      if (m.status) tag(n.x, n.y - 54, m.status, '#e8dcc0', 9)
    }

    raf = requestAnimationFrame(draw)
  }
  raf = requestAnimationFrame(draw)

  return {
    canvas,
    onNear: (fn) => nearListeners.push(fn),
    current: () => near,
    setPaused: (v) => {
      paused = v
      if (v) stop()
    },
    setHidden: (v) => {
      paused = v
      if (v) stop()
      canvas.style.display = v ? 'none' : ''
      tagCanvas.style.display = v ? 'none' : ''
    },
    recenter: () => {
      stop()
      x = 260
      y = 250
    },
    destroy: () => {
      cancelAnimationFrame(raf)
      removeEventListener('keydown', onKeyDown)
      removeEventListener('keyup', onKeyUp)
      removeEventListener('blur', stop)
      removeEventListener('resize', resize)
      canvas.remove()
      tagCanvas.remove()
    },
  }
}
