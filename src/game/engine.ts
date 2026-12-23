import { TILE } from './pixel'
import { T, getAtlas } from './tiles'
import { CH_H, CH_W, DIRS, type Dir, type Look, getCharSheet, makeCloud } from './sprites'
import {
  OVERWORLD,
  buildInterior,
  buildOverworld,
  canWalk,
  portalAt,
  type GameMap,
  type MapObject,
} from './map'
import { roleMeta } from '../state/roles'
import { memberById, state, subProgress } from '../state/store'
import { myLook } from '../state/progress'

/**
 * 2D 탑다운 게임 루프.
 *
 * 캔버스를 저해상도(논리 픽셀)로 잡고 CSS로 확대해서 픽셀을 보존한다.
 * 320x240 안팎으로 그린 걸 3~5배로 띄우는 식이라, 매 프레임 그리는 양이 적다.
 */

export interface Actor {
  id: string
  x: number
  y: number
  dir: Dir
  look: Look
  name: string
  color: string
  /** 머리 위 말풍선 */
  say?: string
  moving: boolean
  anim: number
  /** NPC 가 걸어갈 목표 */
  tx?: number
  ty?: number
}

export interface Game {
  canvas: HTMLCanvasElement
  /** 현재 맵이 바뀔 때 알림 (UI가 탭을 바꾸는 데 쓴다) */
  onEnter: (fn: (mapId: string, name: string) => void) => void
  /** 가까운 대상 안내 문구가 바뀔 때 */
  onHint: (fn: (text: string | null) => void) => void
  attachStick: (el: HTMLElement) => void
  destroy: () => void
}

const SPEED = 62

export const createGame = (mount: HTMLElement): Game => {
  const canvas = document.createElement('canvas')
  canvas.className = 'game-canvas'
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  mount.appendChild(canvas)

  const atlas = getAtlas()
  const cloud = makeCloud()

  const maps = new Map<string, GameMap>()
  maps.set(OVERWORLD, buildOverworld())
  for (const k of ['hall', 'studio', 'gallery', 'room']) maps.set(k, buildInterior(k))

  // 실내 출구는 마을의 해당 건물 문 앞으로 돌려보낸다
  const village = maps.get(OVERWORLD)!
  for (const p of village.portals) {
    const inner = maps.get(p.to)
    if (!inner) continue
    // 실내 입장 지점: 출구 매트 바로 위
    const exit = inner.portals[0]
    p.spawn = { x: exit.x + TILE / 2, y: exit.y - 2 }
    exit.spawn = { x: p.x + TILE / 2, y: p.y + p.h + 6 }
  }

  let map = village
  let scale = 3

  /* ----- 등장인물 ----- */

  const player: Actor = {
    id: 'me',
    x: 22 * TILE + 8,
    y: 31 * TILE,
    dir: 'up',
    look: myLook,
    name: '나',
    color: '#7cf3c4',
    moving: false,
    anim: 0,
  }

  const npcs: Actor[] = state.members
    .filter((m) => !m.isMe)
    .map((m, i) => ({
      id: m.id,
      x: (18 + i * 3) * TILE,
      y: (20 + (i % 2) * 2) * TILE,
      dir: 'down' as Dir,
      look: {
        skin: '#f2cfa8',
        hair: ['#8a4b2a', '#3b2b22', '#d9a62c'][i % 3],
        shirt: m.avatarColor,
        pants: '#3a4668',
      },
      name: m.name,
      color: m.avatarColor,
      moving: false,
      anim: 0,
    }))

  const actorsOn = (id: string) => (id === OVERWORLD ? [player, ...npcs] : [player])

  /* ----- 입력 ----- */

  const keys = new Set<string>()
  const stick = { x: 0, y: 0 }

  /** 입력란에 타이핑 중일 때는 캐릭터가 같이 움직이면 안 된다 */
  const typing = (e: Event) => {
    const t = e.target as HTMLElement | null
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (typing(e)) return
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault()
    keys.add(e.key.toLowerCase())
  }
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase())
  const onBlur = () => keys.clear()
  addEventListener('keydown', onKeyDown)
  addEventListener('keyup', onKeyUp)
  addEventListener('blur', onBlur)

  const axis = () => {
    let ax = stick.x
    let ay = stick.y
    if (keys.has('a') || keys.has('arrowleft')) ax -= 1
    if (keys.has('d') || keys.has('arrowright')) ax += 1
    if (keys.has('w') || keys.has('arrowup')) ay -= 1
    if (keys.has('s') || keys.has('arrowdown')) ay += 1
    const len = Math.hypot(ax, ay)
    return len > 1 ? { x: ax / len, y: ay / len } : { x: ax, y: ay }
  }

  /* ----- 화면 크기 ----- */

  const resize = () => {
    const w = innerWidth
    const h = innerHeight
    scale = Math.max(2, Math.min(5, Math.round(Math.min(w / 340, h / 250))))
    canvas.width = Math.ceil(w / scale)
    canvas.height = Math.ceil(h / scale)
    ctx.imageSmoothingEnabled = false
  }
  resize()
  addEventListener('resize', resize)

  /* ----- 전환 ----- */

  let fade = 0 // 1 = 완전히 어두움
  let pending: { to: string; x: number; y: number } | null = null
  let portalLock = 0

  const enterListeners: ((id: string, name: string) => void)[] = []
  const hintListeners: ((t: string | null) => void)[] = []
  let lastHint: string | null = null

  const go = (to: string, x: number, y: number) => {
    pending = { to, x, y }
    fade = 0.001
  }

  /* ----- 그리기 ----- */

  const cam = { x: 0, y: 0 }

  const drawGround = (t: number) => {
    const x0 = Math.max(0, Math.floor(cam.x / TILE))
    const y0 = Math.max(0, Math.floor(cam.y / TILE))
    const x1 = Math.min(map.w - 1, Math.ceil((cam.x + canvas.width) / TILE))
    const y1 = Math.min(map.h - 1, Math.ceil((cam.y + canvas.height) / TILE))
    const waterFrame = Math.floor(t * 2) % 2

    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++) {
        let id = map.ground[ty * map.w + tx]
        if (id === T.WATER && waterFrame) id = T.WATER2
        ctx.drawImage(
          atlas,
          id * TILE,
          0,
          TILE,
          TILE,
          tx * TILE - cam.x,
          ty * TILE - cam.y,
          TILE,
          TILE,
        )
      }
  }

  const drawActor = (a: Actor) => {
    const sheet = getCharSheet(a.look)
    const di = DIRS.indexOf(a.dir)
    const frame = a.moving ? 1 + (Math.floor(a.anim) % 2) : 0
    const x = Math.round(a.x - CH_W / 2 - cam.x)
    const y = Math.round(a.y - CH_H - cam.y)

    // 발밑 그림자
    ctx.fillStyle = 'rgba(28,36,24,0.25)'
    ctx.beginPath()
    ctx.ellipse(x + CH_W / 2, y + CH_H - 1, 6, 2.5, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.drawImage(sheet, frame * CH_W, di * CH_H, CH_W, CH_H, x, y, CH_W, CH_H)
  }

  /** 이름표 · 말풍선은 캐릭터 위에 작게 */
  const drawTag = (a: Actor) => {
    const x = Math.round(a.x - cam.x)
    const y = Math.round(a.y - CH_H - cam.y) - 4

    ctx.font = '6px monospace'
    ctx.textAlign = 'center'
    const label = a.name
    const w = ctx.measureText(label).width + 6

    ctx.fillStyle = 'rgba(16,20,32,0.72)'
    ctx.fillRect(x - w / 2, y - 7, w, 8)
    ctx.fillStyle = a.color
    ctx.fillText(label, x, y - 1)

    if (a.say) {
      ctx.font = '6px monospace'
      const bw = ctx.measureText(a.say).width + 8
      ctx.fillStyle = 'rgba(16,20,32,0.86)'
      ctx.fillRect(x - bw / 2, y - 18, bw, 9)
      ctx.fillStyle = '#e8edf7'
      ctx.fillText(a.say, x, y - 11)
    }
    ctx.textAlign = 'left'
  }

  /** 작업실 책상 위 진척도 바 */
  const drawDeskProgress = () => {
    if (!map.roleDesks) return
    for (const d of map.roleDesks) {
      const subs = state.project.topics.flatMap((tp) => tp.subs).filter((s) => s.role === d.role)
      const v = subs.length ? subs.reduce((a, s) => a + subProgress(s.id), 0) / subs.length : 0
      const meta = roleMeta(d.role)
      const x = Math.round(d.x - cam.x) - 16
      const y = Math.round(d.y - cam.y) - 30

      ctx.fillStyle = 'rgba(16,20,32,0.8)'
      ctx.fillRect(x - 1, y - 1, 34, 7)
      ctx.fillStyle = '#2b3350'
      ctx.fillRect(x, y, 32, 5)
      ctx.fillStyle = meta.color
      ctx.fillRect(x, y, Math.round(32 * v), 5)
    }
  }

  const clouds = [
    { x: 40, y: 60, s: 0.3 },
    { x: 420, y: 180, s: 0.22 },
    { x: 220, y: 420, s: 0.26 },
    { x: 560, y: 480, s: 0.2 },
  ]

  /* ----- 루프 ----- */

  let raf = 0
  let last = performance.now()

  const frame = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    const t = now / 1000

    /* 전환 중이면 입력을 막는다 */
    if (pending) {
      fade = Math.min(1, fade + dt * 4)
      if (fade >= 1) {
        const next = maps.get(pending.to)!
        map = next
        player.x = pending.x
        player.y = pending.y
        player.dir = next.indoor ? 'up' : 'down'
        portalLock = 0.6
        pending = null
        for (const fn of enterListeners) fn(map.id, map.name)
      }
    } else if (fade > 0) {
      fade = Math.max(0, fade - dt * 3)
    }

    if (!pending) {
      const a = axis()
      player.moving = a.x !== 0 || a.y !== 0
      if (player.moving) {
        if (Math.abs(a.x) > Math.abs(a.y)) player.dir = a.x < 0 ? 'left' : 'right'
        else player.dir = a.y < 0 ? 'up' : 'down'
        player.anim += dt * 7

        const nx = player.x + a.x * SPEED * dt
        const ny = player.y + a.y * SPEED * dt
        if (canWalk(map, nx, player.y)) player.x = nx
        if (canWalk(map, player.x, ny)) player.y = ny
      }

      portalLock = Math.max(0, portalLock - dt)
      if (portalLock === 0) {
        const p = portalAt(map, player.x, player.y)
        if (p) go(p.to, p.spawn.x, p.spawn.y)
      }
    }

    // NPC — 가끔 다음 목적지를 잡고 걸어간다
    if (map.id === OVERWORLD)
      for (const n of npcs) {
        if (n.tx === undefined || Math.hypot(n.tx - n.x, n.ty! - n.y) < 3) {
          if (Math.random() < 0.012) {
            n.tx = n.x + (Math.random() - 0.5) * 90
            n.ty = n.y + (Math.random() - 0.5) * 70
          } else {
            n.moving = false
            continue
          }
        }
        const dx = n.tx! - n.x
        const dy = n.ty! - n.y
        const len = Math.hypot(dx, dy) || 1
        const vx = (dx / len) * SPEED * 0.55 * dt
        const vy = (dy / len) * SPEED * 0.55 * dt
        if (canWalk(map, n.x + vx, n.y)) n.x += vx
        else n.tx = undefined
        if (canWalk(map, n.x, n.y + vy)) n.y += vy
        else n.ty = undefined
        n.moving = true
        n.anim += dt * 6
        if (Math.abs(dx) > Math.abs(dy)) n.dir = dx < 0 ? 'left' : 'right'
        else n.dir = dy < 0 ? 'up' : 'down'
        const mem = memberById(n.id)
        n.say = mem?.status
      }

    /* 카메라 */
    const camW = canvas.width
    const camH = canvas.height
    const worldW = map.w * TILE
    const worldH = map.h * TILE
    cam.x = worldW <= camW ? (worldW - camW) / 2 : clamp(player.x - camW / 2, 0, worldW - camW)
    cam.y = worldH <= camH ? (worldH - camH) / 2 : clamp(player.y - camH / 2, 0, worldH - camH)
    cam.x = Math.round(cam.x)
    cam.y = Math.round(cam.y)

    /* 그리기 */
    ctx.fillStyle = map.indoor ? '#2a2033' : '#59c6e0'
    ctx.fillRect(0, 0, camW, camH)
    drawGround(t)

    const drawables: { y: number; fn: () => void }[] = []
    for (const o of map.objects as MapObject[])
      drawables.push({
        y: o.y,
        fn: () =>
          ctx.drawImage(o.sprite, Math.round(o.x - o.sprite.width / 2 - cam.x), Math.round(o.y - o.sprite.height - cam.y)),
      })
    for (const a of actorsOn(map.id)) drawables.push({ y: a.y, fn: () => drawActor(a) })
    drawables.sort((p, q) => p.y - q.y)
    for (const d of drawables) d.fn()

    drawDeskProgress()
    for (const a of actorsOn(map.id)) drawTag(a)

    // 구름 — 바깥에서만, 느리게 흘러간다
    if (!map.indoor)
      for (const c of clouds) {
        const x = ((c.x + t * 6) % (worldW + 120)) - 60
        ctx.globalAlpha = 0.75
        ctx.drawImage(cloud, Math.round(x - cam.x * c.s), Math.round(c.y - cam.y * c.s))
        ctx.globalAlpha = 1
      }

    /* 가까운 대상 안내 */
    let hint: string | null = null
    const near = portalAt(map, player.x, player.y - 2)
    if (near && !map.indoor) hint = `${near.label} — 들어가는 중…`
    else
      for (const o of map.objects)
        if (o.hint && Math.abs(o.x - player.x) < 36 && Math.abs(o.y - player.y) < 40) {
          hint = o.hint
          break
        }
    if (hint !== lastHint) {
      lastHint = hint
      for (const fn of hintListeners) fn(hint)
    }

    /* 전환 페이드 */
    if (fade > 0) {
      ctx.fillStyle = `rgba(8,10,16,${fade})`
      ctx.fillRect(0, 0, camW, camH)
    }

    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  /* ----- 모바일 조이스틱 ----- */

  const attachStick = (el: HTMLElement) => {
    const knob = el.querySelector<HTMLElement>('.knob')
    if (!knob) return
    let id: number | null = null
    const center = { x: 0, y: 0 }
    const R = 42

    const set = (cx: number, cy: number) => {
      let dx = cx - center.x
      let dy = cy - center.y
      const len = Math.hypot(dx, dy)
      if (len > R) {
        dx = (dx / len) * R
        dy = (dy / len) * R
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`
      stick.x = dx / R
      stick.y = dy / R
    }
    el.addEventListener('pointerdown', (e) => {
      id = e.pointerId
      el.setPointerCapture(e.pointerId)
      const r = el.getBoundingClientRect()
      center.x = r.left + r.width / 2
      center.y = r.top + r.height / 2
      set(e.clientX, e.clientY)
    })
    el.addEventListener('pointermove', (e) => {
      if (id === e.pointerId) set(e.clientX, e.clientY)
    })
    const end = () => {
      id = null
      stick.x = 0
      stick.y = 0
      knob.style.transform = 'translate(0,0)'
    }
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
  }

  return {
    canvas,
    onEnter: (fn) => enterListeners.push(fn),
    onHint: (fn) => hintListeners.push(fn),
    attachStick,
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

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
