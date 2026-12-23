import { drawActor, finished, type Motion } from './actor'
import { memberById, state } from '../state/store'

/**
 * 건물 안 — 프로젝트를 만들 때 고른 공간이 나온다.
 *
 * 배경은 아이소메트릭 일러스트 한 장이라 충돌 데이터가 없다. 그래서 원본
 * 프로토타입처럼 '걸어다닐 수 있는 바닥'을 배경 비율 좌표 위의 간단한 식으로
 * 잡는다. 카페만 바닥 모양이 달라서 따로 둔다.
 */

export const ROOMS = [
  '캠퍼스 새벽 카페',
  '벚꽃 캠퍼스',
  '별빛 마법 도서관',
  '태엽 연구소',
  '네온 시티',
  '궤도 정거장',
] as const

export interface Room {
  canvas: HTMLCanvasElement
  setPaused: (v: boolean) => void
  /** 작업을 체크했을 때 완료 동작을 한 번 재생 */
  celebrate: () => void
  destroy: () => void
}

interface Mate {
  id: string
  x: number
  y: number
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export const createRoom = (mount: HTMLElement, roomIndex: number): Room => {
  const cafe = roomIndex === 0

  const canvas = document.createElement('canvas')
  canvas.className = 'room-canvas'
  const ctx = canvas.getContext('2d')!
  mount.appendChild(canvas)

  const bg = new Image()
  let bgReady = false
  bg.onload = () => {
    bgReady = true
  }
  bg.src = `/rooms/${roomIndex}.webp`

  let W = innerWidth
  let H = innerHeight
  let dpr = 1

  const resize = () => {
    W = innerWidth
    H = innerHeight
    dpr = Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.imageSmoothingEnabled = true
  }
  resize()
  addEventListener('resize', resize)

  /* ---------------- 바닥 ---------------- */

  /** 배경 비율 좌표(0~1)를 걸어다닐 수 있는 영역 안으로 끌어당긴다 */
  const floor = (x: number, y: number) => {
    const left = cafe ? 0.335 : 0.17
    const right = cafe ? 0.8 : 0.83
    x = clamp(x, left, right)
    const top = cafe ? 0.69 + 0.11 * (x - 0.34) : 0.63 - 0.2 * Math.abs(x - 0.5)
    const bottom = cafe
      ? Math.min(0.89, 0.766 + 0.63 * (x - 0.34))
      : 0.84 - 0.42 * Math.abs(x - 0.5)
    return { x, y: clamp(y, Math.min(top, bottom), bottom) }
  }

  /** 배경을 화면에 꽉 채우고, 캐릭터를 따라 살짝 움직인다 */
  const camera = () => {
    const ratio = cafe ? 2 : 1.5
    const h = Math.max(H, W / ratio)
    const w = ratio * h
    // 좁은 화면에서는 캐릭터를 따라 가로로 움직이고, 넓은 화면에서는 가운데 고정
    const bx = clamp(W * 0.5 - pos.x * w, W - w, 0)
    const by = clamp((H - h) * 0.85, H - h, 0)
    return [W < 740 ? bx : (W - w) * 0.5, by, w, h] as const
  }

  /* ---------------- 상태 ---------------- */

  let pos = floor(0.5, 0.78)
  let goal: { x: number; y: number } | null = null
  let faceLeft = false
  let motion: Motion = 'idle'
  let motionTime = 0
  let once: Motion | null = null
  let paused = false

  // 들어오자마자 한 번 손을 흔든다
  once = 'wave'

  const mates: Mate[] = state.members
    .filter((m) => !m.isMe)
    .slice(0, 3)
    .map((m, i) => {
      const p = floor(cafe ? 0.42 + i * 0.13 : 0.3 + i * 0.2, 0.74)
      return { id: m.id, x: p.x, y: p.y }
    })

  /* ---------------- 입력 ---------------- */

  const keys = new Set<string>()
  const typingIn = (e: Event) => {
    const el = e.target as HTMLElement | null
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (paused || typingIn(e)) return
    const k = e.key.toLowerCase()
    if (['w', 'a', 's', 'd', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) {
      e.preventDefault()
      keys.add(k)
      goal = null
    }
  }
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase())
  const onBlur = () => keys.clear()
  addEventListener('keydown', onKeyDown)
  addEventListener('keyup', onKeyUp)
  addEventListener('blur', onBlur)

  canvas.onpointerdown = (e) => {
    if (paused) return
    const [bx, by, bw, bh] = camera()
    goal = floor((e.clientX - bx) / bw, (e.clientY - by) / bh)
  }

  /* ---------------- 이동 ---------------- */

  const move = (dt: number) => {
    const [, , bw, bh] = camera()
    const dx =
      Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'))
    const dy =
      Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup'))

    if (dx || dy) goal = floor(pos.x + dx * 0.1, pos.y + ((dy * 0.1 * bw) / bh))
    if (!goal) return false

    const a = (goal.x - pos.x) * bw
    const b = (goal.y - pos.y) * bh
    const dist = Math.hypot(a, b)
    if (dist < 1.2) {
      goal = null
      return false
    }
    if (Math.abs(a) > 1) faceLeft = a < 0
    const n = Math.min(1, (dt * bh * 0.41) / dist)
    pos = floor(pos.x + (n * a) / bw, pos.y + (n * b) / bh)
    if (n === 1) goal = null
    return true
  }

  /* ---------------- 루프 ---------------- */

  let raf = 0
  let last = performance.now()

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now

    const walking = paused ? false : move(dt)

    // 한 번만 재생하는 동작이 우선
    if (once) {
      motionTime += dt
      if (finished(once, motionTime) || walking) {
        once = null
        motionTime = 0
      }
    }
    if (!once) {
      const want: Motion = walking ? 'walk' : 'idle'
      if (want !== motion) {
        motion = want
        motionTime = 0
      }
      motionTime += dt
    }

    const [bx, by, bw, bh] = camera()

    ctx.fillStyle = '#0e1428'
    ctx.fillRect(0, 0, W, H)
    if (bgReady) ctx.drawImage(bg, bx, by, bw, bh)

    const figH = bh * 0.112

    // 팀원은 자기 자리에서 작업 중. 캐릭터보다 뒤에 있으면 먼저 그린다.
    const drawables = [
      ...mates.map((m) => ({
        y: m.y,
        fn: () => {
          drawActor(ctx, {
            motion: 'work',
            time: now / 1000 + m.x * 3,
            x: bx + m.x * bw,
            y: by + m.y * bh,
            height: figH,
          })
          const mem = memberById(m.id)
          if (mem) nameTag(bx + m.x * bw, by + m.y * bh - figH - 6, mem.name, mem.avatarColor)
        },
      })),
      {
        y: pos.y,
        fn: () =>
          drawActor(ctx, {
            motion: once ?? motion,
            time: motionTime,
            x: bx + pos.x * bw,
            y: by + pos.y * bh,
            height: figH,
            faceLeft,
            once: !!once,
          }),
      },
    ]
    drawables.sort((p, q) => p.y - q.y)
    for (const d of drawables) d.fn()

    raf = requestAnimationFrame(frame)
  }

  const nameTag = (x: number, y: number, text: string, color: string) => {
    ctx.font = '600 11px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const w = ctx.measureText(text).width + 12
    ctx.fillStyle = '#0a1029cc'
    ctx.beginPath()
    ctx.roundRect(x - w / 2, y - 9, w, 18, 9)
    ctx.fill()
    ctx.fillStyle = color
    ctx.fillText(text, x, y + 0.5)
  }

  raf = requestAnimationFrame(frame)

  return {
    canvas,
    setPaused: (v) => {
      paused = v
      if (v) keys.clear()
    },
    celebrate: () => {
      once = 'done'
      motionTime = 0
    },
    destroy: () => {
      cancelAnimationFrame(raf)
      removeEventListener('keydown', onKeyDown)
      removeEventListener('keyup', onKeyUp)
      removeEventListener('blur', onBlur)
      removeEventListener('resize', resize)
      canvas.remove()
    },
  }
}
