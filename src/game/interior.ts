import { drawActor, finished, type Motion } from './actor'
import type { Interactable, SpaceDef } from './spaces'
import { memberById, state } from '../state/store'

/**
 * 공간 안.
 *
 * 배경은 일러스트 한 장이고, 가구 충돌과 상호작용은 spaces.ts 의 비율 좌표 데이터로
 * 따로 관리한다. 배경을 '잘라서 채우기' 대신 '전체가 보이게 맞추기'로 그려서
 * 화면 비율이 달라져도 가구 좌표와 화면 위치가 어긋나지 않는다.
 */

export const ROOMS = [
  '캠퍼스 새벽 카페',
  '벚꽃 캠퍼스',
  '별빛 마법 도서관',
  '태엽 연구소',
  '네온 시티',
  '궤도 정거장',
] as const

/** 캐릭터 상태 */
export type CharState = 'idle' | 'walking' | 'sitting' | 'working' | 'meeting'

export interface Room {
  canvas: HTMLCanvasElement
  /** 가까운 시설물이 바뀔 때 */
  onNear: (fn: (it: Interactable | null) => void) => void
  /** 지금 가까운 시설물 */
  current: () => Interactable | null
  /** 앉아 있는지 */
  seated: () => Interactable | null
  /** E 와 같은 동작 — 앉기/일어서기/패널 열기 중 하나를 수행하고, 열 패널 id 를 돌려준다 */
  interact: () => string | null
  setPaused: (v: boolean) => void
  celebrate: () => void
  toggleDebug: () => void
  destroy: () => void
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export const createRoom = (mount: HTMLElement, space: SpaceDef): Room => {
  const canvas = document.createElement('canvas')
  canvas.className = 'room-canvas'
  const ctx = canvas.getContext('2d')!
  mount.appendChild(canvas)

  // 배경은 이미지 주소이거나, 타일로 조립해 둔 캔버스다
  let bg: CanvasImageSource | null = typeof space.bg === 'string' ? null : space.bg
  let bgReady = bg !== null
  if (typeof space.bg === 'string') {
    const img = new Image()
    img.onload = () => {
      bg = img
      bgReady = true
    }
    img.src = space.bg
  }

  let W = innerWidth
  let H = innerHeight
  let dpr = 1
  let debug = false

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

  /**
   * 배경을 화면 안에 전부 들어오게 맞춘다(contain).
   * 잘라서 채우면(cover) 좁은 화면에서 가구가 화면 밖으로 밀려나 상호작용이 안 된다.
   */
  const view = () => {
    const pad = 8
    const availW = W - pad * 2
    const availH = H - 96 // 위 HUD, 아래 안내 자리
    let w = availW
    let h = w / space.ratio
    if (h > availH) {
      h = availH
      w = h * space.ratio
    }
    return [Math.round((W - w) / 2), Math.round((H - h) / 2 + 12), w, h] as const
  }

  /* ---------------- 상태 ---------------- */

  let pos = space.floor(space.spawn.x, space.spawn.y)
  let goal: { x: number; y: number } | null = null
  let faceLeft = false
  let charState: CharState = 'idle'
  let motionTime = 0
  let once: Motion | null = 'wave'
  let paused = false
  let sitting: Interactable | null = null

  let near: Interactable | null = null
  const nearListeners: ((it: Interactable | null) => void)[] = []

  /** 팀원은 자기 좌석에 앉혀 둔다 (좌석 중복 사용 방지) */
  const mates = state.members
    .filter((m) => !m.isMe)
    .map((m) => ({ id: m.id, seat: space.items.find((i) => i.ownerId === m.id) }))
    .filter((m): m is { id: string; seat: Interactable } => !!m.seat)

  const takenByMate = (it: Interactable) => mates.some((m) => m.seat.id === it.id)

  /* ---------------- 충돌 ---------------- */

  /** 가구가 막고 있는지. 충돌은 바닥 사각형 기준 */
  const blocked = (x: number, y: number) =>
    space.items.some((it) => {
      const c = it.collision
      if (!c) return false
      return Math.abs(x - c.x) < c.w / 2 && y > c.y - c.h && y < c.y + c.h
    })

  const place = (x: number, y: number) => {
    const p = space.floor(x, y)
    return blocked(p.x, p.y) ? null : p
  }

  /* ---------------- 입력 ---------------- */

  const keys = new Set<string>()
  const typingIn = (e: Event) => {
    const el = e.target as HTMLElement | null
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (paused || typingIn(e)) return
    const k = e.key.toLowerCase()
    if (k === '0') {
      debug = !debug
      return
    }
    if (sitting) return // 앉아 있으면 이동 입력을 받지 않는다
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
    if (paused || sitting) return
    const [bx, by, bw, bh] = view()
    goal = space.floor((e.clientX - bx) / bw, (e.clientY - by) / bh)
  }

  /* ---------------- 이동 ---------------- */

  const move = (dt: number) => {
    if (sitting) return false
    const [, , bw, bh] = view()
    const dx =
      Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'))
    const dy =
      Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup'))

    if (dx || dy) goal = space.floor(pos.x + dx * 0.1, pos.y + (dy * 0.1 * bw) / bh)
    if (!goal) return false

    const a = (goal.x - pos.x) * bw
    const b = (goal.y - pos.y) * bh
    const dist = Math.hypot(a, b)
    if (dist < 1.2) {
      goal = null
      return false
    }
    if (Math.abs(a) > 1) faceLeft = a < 0
    const n = Math.min(1, (dt * bh * 0.42) / dist)
    const next = place(pos.x + (n * a) / bw, pos.y + (n * b) / bh)
    if (!next) {
      goal = null
      return false
    }
    pos = next
    if (n === 1) goal = null
    return true
  }

  /** 가장 가까운 상호작용 대상 (반경 안에 있을 때만) */
  const findNear = () => {
    let best: Interactable | null = null
    let bestD = Infinity
    for (const it of space.items) {
      if (it.type === 'chair' && takenByMate(it)) continue
      const d = Math.hypot(it.x - pos.x, (it.y - pos.y) / space.ratio)
      if (d < it.radius && d < bestD) {
        bestD = d
        best = it
      }
    }
    return best
  }

  /* ---------------- 착석 ---------------- */

  const sit = (it: Interactable) => {
    if (!it.seat) return
    sitting = it
    pos = { x: it.seat.x, y: it.seat.y }
    faceLeft = it.seat.face === 'left'
    charState = 'working'
    motionTime = 0
    once = null
    keys.clear()
    goal = null
  }

  const stand = () => {
    if (!sitting) return
    const back = space.floor(sitting.x, sitting.y + 0.05)
    pos = back
    sitting = null
    charState = 'idle'
    motionTime = 0
  }

  /** E 또는 화면 버튼 */
  const interact = (): string | null => {
    if (paused) return null
    if (sitting) {
      stand()
      return null
    }
    const it = near
    if (!it) return null
    if (it.type === 'chair' && it.seat) {
      sit(it)
      return it.action
    }
    return it.action
  }

  /* ---------------- 루프 ---------------- */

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

  let raf = 0
  let last = performance.now()

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now

    const walking = paused ? false : move(dt)

    if (!sitting) {
      if (once) {
        motionTime += dt
        if (finished(once, motionTime) || walking) {
          once = null
          motionTime = 0
        }
      }
      if (!once) {
        const want: CharState = walking ? 'walking' : 'idle'
        if (want !== charState) {
          charState = want
          motionTime = 0
        }
        motionTime += dt
      }
    } else {
      motionTime += dt
    }

    const hit = paused ? null : findNear()
    if (hit !== near) {
      near = hit
      for (const fn of nearListeners) fn(near)
    }

    const [bx, by, bw, bh] = view()

    ctx.fillStyle = '#10152b'
    ctx.fillRect(0, 0, W, H)
    if (bgReady && bg) ctx.drawImage(bg, bx, by, bw, bh)

    const figH = bh * space.figure

    const drawOne = (
      px: number,
      py: number,
      motion: Motion,
      t: number,
      flip: boolean,
      tint?: string,
    ) =>
      drawActor(ctx, {
        motion,
        time: t,
        x: bx + px * bw,
        y: by + py * bh,
        height: figH,
        faceLeft: flip,
        once: motion === 'wave' || motion === 'done',
        tint,
      })

    // 발밑 기준 정렬 — 앞에 있는 사람이 위에 그려진다
    const drawables: { y: number; fn: () => void }[] = []

    for (const m of mates) {
      const mem = memberById(m.id)
      const s = m.seat.seat!
      drawables.push({
        y: s.y,
        fn: () => {
          drawOne(s.x, s.y, 'sit', now / 1000 + s.x * 3, s.face === 'left', mem?.avatarColor)
          if (mem) nameTag(bx + s.x * bw, by + s.y * bh - figH * 0.72, mem.name, mem.avatarColor)
        },
      })
    }

    drawables.push({
      y: pos.y,
      fn: () => {
        const motion: Motion = sitting
          ? 'sit'
          : once
            ? once
            : charState === 'walking'
              ? 'walk'
              : 'idle'
        drawOne(pos.x, pos.y, motion, motionTime, faceLeft)
      },
    })

    drawables.sort((p, q) => p.y - q.y)
    for (const d of drawables) d.fn()

    /* 개발용 — 충돌 영역, 좌석, 상호작용 반경 */
    if (debug) {
      ctx.lineWidth = 1
      for (const it of space.items) {
        const cx = bx + it.x * bw
        const cy = by + it.y * bh
        ctx.strokeStyle = '#7ff6d0'
        ctx.beginPath()
        ctx.ellipse(cx, cy, it.radius * bw, (it.radius * bw) / space.ratio, 0, 0, Math.PI * 2)
        ctx.stroke()
        if (it.collision) {
          const c = it.collision
          ctx.strokeStyle = '#ff6b8a'
          ctx.strokeRect(bx + (c.x - c.w / 2) * bw, by + (c.y - c.h) * bh, c.w * bw, c.h * 2 * bh)
        }
        if (it.seat) {
          ctx.fillStyle = '#ffc078'
          ctx.fillRect(bx + it.seat.x * bw - 3, by + it.seat.y * bh - 3, 6, 6)
        }
        ctx.fillStyle = '#fff'
        ctx.font = '10px monospace'
        ctx.textAlign = 'center'
        ctx.fillText(it.id, cx, cy - 6)
      }
      ctx.fillStyle = '#7ff6d0'
      ctx.fillRect(bx + pos.x * bw - 3, by + pos.y * bh - 3, 6, 6)
      ctx.textAlign = 'left'
      ctx.fillStyle = '#fff'
      ctx.fillText(
        `pos ${pos.x.toFixed(3)}, ${pos.y.toFixed(3)}  ${sitting ? 'sitting ' + sitting.id : charState}`,
        bx + 8,
        by + 16,
      )
      ctx.strokeStyle = '#ffffff55'
      ctx.strokeRect(bx, by, bw, bh)
    }

    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  return {
    canvas,
    onNear: (fn) => nearListeners.push(fn),
    current: () => near,
    seated: () => sitting,
    interact,
    setPaused: (v) => {
      paused = v
      if (v) keys.clear()
    },
    celebrate: () => {
      if (sitting) return
      once = 'done'
      motionTime = 0
    },
    toggleDebug: () => {
      debug = !debug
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

export { clamp }
