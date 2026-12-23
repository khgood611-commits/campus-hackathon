import { H, PLACES, SPAWN, W, atlasImage, canWalk, type Place } from './world'
import { drawActor } from './actor'
import { myLook } from '../state/progress'
import { memberById, state } from '../state/store'

/**
 * 바깥 지도 루프.
 *
 * 조작 세 가지를 모두 받는다 — 키보드(WASD/방향키), 드래그 조이스틱,
 * 그리고 땅을 탭하면 BFS 로 길을 찾아 걸어간다(모바일에서 가장 편하다).
 */

type Ctx = CanvasRenderingContext2D

/** 화면에 보여줄 지도 폭(월드 px). 이걸 기준으로 확대율을 정한다 */
const VIEW_W = 900
/** 캐릭터 키(월드 px) — 지도의 문 높이에 맞췄다 */
const CH_H = 64
const SPEED = 150

/** 길찾기 격자 간격 */
const STEP = 8
const GW = Math.ceil(W / STEP)

export interface Game {
  canvas: HTMLCanvasElement
  onNear: (fn: (p: Place | null) => void) => void
  current: () => Place | null
  setPaused: (v: boolean) => void
  setHidden: (v: boolean) => void
  recenter: () => void
  destroy: () => void
}

interface Npc {
  id: string
  x: number
  y: number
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
  mount.appendChild(canvas)

  // 이름표는 확대되지 않는 레이어에 그려야 한글이 깨지지 않는다
  const tagCanvas = document.createElement('canvas')
  tagCanvas.className = 'tag-canvas'
  const tctx = tagCanvas.getContext('2d')!
  mount.appendChild(tagCanvas)

  let x = SPAWN.x
  let y = SPAWN.y
  let camX = 0
  let camY = 0
  let zoom = 1.5
  let faceLeft = false
  let animT = 0
  let moving = false
  let paused = false

  let path: [number, number][] = []
  let drag: { id: number; a: number; b: number; u: number; w: number; active: boolean } | null = null
  const keys: Record<string, 1> = {}

  let near: Place | null = null
  const nearListeners: ((p: Place | null) => void)[] = []

  /* ---------------- 길찾기 ---------------- */

  /** 땅 위 격자에서 너비 우선 탐색. 건물을 누르면 문 앞으로 보정한다. */
  const route = (ax: number, ay: number) => {
    const door = PLACES.find((p) => Math.abs(p.x - ax) < 190 && ay > p.labelY - 60 && ay < p.y + 70)
    if (door) {
      ax = door.x
      ay = door.y
    }
    const key = (gx: number, gy: number) => gy * GW + gx
    const start = key(Math.round(x / STEP), Math.round(y / STEP))
    const q = [start]
    const prev = new Map<number, number>([[start, -1]])
    let best = start
    let dist = Infinity

    for (let i = 0; i < q.length && i < 60000; i++) {
      const z = q[i]
      const gx = z % GW
      const gy = Math.floor(z / GW)
      const d = (gx * STEP - ax) ** 2 + (gy * STEP - ay) ** 2
      if (d < dist) {
        dist = d
        best = z
        if (d <= STEP * STEP) break
      }
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = gx + dx
        const ny = gy + dy
        if (nx < 0 || ny < 0 || nx >= GW) continue
        const n = key(nx, ny)
        if (prev.has(n)) continue
        if (!canWalk(nx * STEP, ny * STEP)) continue
        prev.set(n, z)
        q.push(n)
      }
    }

    path = []
    while (best !== start && prev.get(best) !== undefined) {
      path.push([(best % GW) * STEP, Math.floor(best / GW) * STEP])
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
      if (!drag.active) route(camX + drag.a / zoom, camY + drag.b / zoom)
      drag = null
    }
  }
  canvas.onpointercancel = () => {
    drag = null
  }

  /* ---------------- 화면 ---------------- */

  let dpr = 1

  const resize = () => {
    zoom = Math.max(1, Math.min(innerWidth / VIEW_W, 2.4))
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
    .map((m, i) => {
      const sx = 640 + i * 90
      const sy = 660 + (i % 2) * 50
      return {
        id: m.id,
        x: sx,
        y: sy,
        tint: m.avatarColor,
        faceLeft: false,
        moving: false,
        phase: Math.random() * 6,
        tx: sx,
        ty: sy,
        wait: Math.random() * 3,
      }
    })

  const stepNpcs = (dt: number) => {
    for (const n of npcs) {
      n.wait -= dt
      n.phase += dt
      const dx = n.tx - n.x
      const dy = n.ty - n.y
      const len = Math.hypot(dx, dy)

      if (len < 4) {
        n.moving = false
        if (n.wait <= 0) {
          for (let k = 0; k < 10; k++) {
            const cx = n.x + (Math.random() - 0.5) * 320
            const cy = n.y + (Math.random() - 0.5) * 200
            if (canWalk(cx, cy)) {
              n.tx = cx
              n.ty = cy
              break
            }
          }
          n.wait = 2 + Math.random() * 5
        }
        continue
      }

      const step = dt * SPEED * 0.45
      const vx = (dx / len) * step
      const vy = (dy / len) * step
      if (canWalk(n.x + vx, n.y)) n.x += vx
      else n.tx = n.x
      if (canWalk(n.x, n.y + vy)) n.y += vy
      else n.ty = n.y
      n.moving = true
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

    const step = dt * SPEED
    moving = false

    if (path.length) {
      const [a, b] = path[path.length - 1]
      const dx = a - x
      const dy = b - y
      const n = Math.hypot(dx, dy)
      if (n <= step) {
        x = a
        y = b
        path.pop()
      } else {
        x += (dx / n) * step
        y += (dy / n) * step
      }
      if (Math.abs(dx) > 1) faceLeft = dx < 0
      moving = true
    } else if (u || w) {
      const n = Math.hypot(u, w)
      const dx = (u / n) * step
      const dy = (w / n) * step
      if (canWalk(x + dx, y)) {
        x += dx
        moving = true
      }
      if (canWalk(x, y + dy)) {
        y += dy
        moving = true
      }
      if (moving && Math.abs(u) > Math.abs(w)) faceLeft = u < 0
    }
    animT += dt

    const hit = PLACES.find((p) => Math.hypot(p.x - x, p.y - y) < 70) ?? null
    if (hit !== near) {
      near = hit
      for (const fn of nearListeners) fn(near)
    }
  }

  /* ---------------- 이름표 ---------------- */

  const toScreen = (wx: number, wy: number) => ({
    x: (wx - camX) * zoom,
    y: (wy - camY) * zoom,
  })

  const roundRect = (c: Ctx, rx: number, ry: number, rw: number, rh: number, r: number) => {
    c.beginPath()
    c.moveTo(rx + r, ry)
    c.arcTo(rx + rw, ry, rx + rw, ry + rh, r)
    c.arcTo(rx + rw, ry + rh, rx, ry + rh, r)
    c.arcTo(rx, ry + rh, rx, ry, r)
    c.arcTo(rx, ry, rx + rw, ry, r)
    c.closePath()
  }

  const tag = (wx: number, wy: number, text: string, color = '#fff7d8', size = 11) => {
    const p = toScreen(wx, wy)
    if (p.x < -120 || p.y < -40 || p.x > innerWidth + 120 || p.y > innerHeight + 40) return
    tctx.font = `600 ${size}px system-ui, sans-serif`
    tctx.textAlign = 'center'
    tctx.textBaseline = 'middle'
    const tw = tctx.measureText(text).width + 12
    const th = size + 8
    tctx.fillStyle = '#1b2440e6'
    roundRect(tctx, p.x - tw / 2, p.y - th / 2, tw, th, th / 2)
    tctx.fill()
    tctx.fillStyle = color
    tctx.fillText(text, p.x, p.y + 0.5)
  }

  /* ---------------- 루프 ---------------- */

  const drawMe = () =>
    drawActor(ctx, {
      motion: moving ? 'walk' : 'idle',
      time: animT,
      x: x - camX,
      y: y - camY,
      height: CH_H,
      faceLeft,
      pixel: true,
      tint: myLook.tint ?? undefined,
    })

  const drawNpc = (n: Npc) =>
    drawActor(ctx, {
      motion: n.moving ? 'walk' : 'idle',
      time: n.phase,
      x: n.x - camX,
      y: n.y - camY,
      height: CH_H,
      faceLeft: n.faceLeft,
      pixel: true,
      tint: n.tint,
    })

  let raf = 0
  let last = performance.now()

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now

    if (!paused) {
      move(dt)
      stepNpcs(dt)
    }

    const cw = canvas.width
    const ch = canvas.height
    camX = W <= cw ? (W - cw) / 2 : Math.max(0, Math.min(x - cw / 2, W - cw))
    camY = H <= ch ? (H - ch) / 2 : Math.max(0, Math.min(y - ch / 2, H - ch))
    camX = Math.round(camX)
    camY = Math.round(camY)

    ctx.fillStyle = '#063b5c'
    ctx.fillRect(0, 0, cw, ch)
    const img = atlasImage()
    if (img) ctx.drawImage(img, -camX, -camY)

    // 목적지 표시
    if (path.length) {
      const [a, b] = path[0]
      ctx.fillStyle = '#ffe08a'
      ctx.beginPath()
      ctx.ellipse(a - camX, b - camY, 7, 4, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    // 깊이 정렬 — 아래에 있는 캐릭터가 위에 그려진다
    const actors = [
      { y, fn: drawMe },
      ...npcs.map((n) => ({ y: n.y, fn: () => drawNpc(n) })),
    ].sort((p, q) => p.y - q.y)
    for (const a of actors) a.fn()

    /* 글자 레이어 */
    tctx.clearRect(0, 0, innerWidth, innerHeight)
    for (const p of PLACES) tag(p.x, p.labelY, p.name, '#ffe9b0', 12)
    for (const n of npcs) {
      const m = memberById(n.id)
      if (!m) continue
      tag(n.x, n.y - CH_H - 10, m.name, m.avatarColor, 10)
      if (m.status) tag(n.x, n.y - CH_H - 28, m.status, '#e8dcc0', 9)
    }

    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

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
      x = SPAWN.x
      y = SPAWN.y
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
