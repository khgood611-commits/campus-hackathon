/**
 * 캐릭터 동작 애니메이션.
 *
 * 받은 시트(걷기·달리기·대기·손흔들기·작업중·작업완료)를 프레임 8장짜리
 * 가로 스트립으로 구워서 public/anim 에 넣어뒀다. 시트마다 여백이 달라서
 * '프레임 높이'가 아니라 '인물 키'를 기준으로 배율을 맞췄기 때문에,
 * 동작을 바꿔도 캐릭터 크기가 변하지 않는다.
 *
 * 걷기·달리기는 오른쪽을 보는 측면 그림이라 왼쪽으로 갈 때는 좌우를 뒤집는다.
 * 나머지는 정면 그림이다.
 */

export type Motion = 'idle' | 'walk' | 'run' | 'wave' | 'work' | 'done' | 'sit'

/** 스트립 한 프레임의 크기 (에셋을 다시 구우면 같이 바꿔야 한다) */
const FRAME: Record<Motion, [number, number]> = {
  walk: [70, 125],
  run: [101, 132],
  idle: [70, 127],
  wave: [71, 124],
  work: [88, 125],
  done: [84, 173],
  // 착석 — work 시트에서 책상 상판 위쪽만 잘라냈다.
  // work 그림에는 책상이 같이 그려져 있어서, 배경에 이미 책상이 있는 자리에
  // 그대로 쓰면 책상이 두 개로 겹친다.
  sit: [88, 88],
}

/** 측면 그림이라 좌우 반전이 필요한 동작 */
const SIDE: Record<Motion, boolean> = {
  walk: true,
  run: true,
  idle: false,
  wave: false,
  work: false,
  done: false,
  sit: false,
}

/** 초당 프레임 수 */
const FPS: Record<Motion, number> = {
  walk: 10,
  run: 13,
  idle: 5,
  wave: 8,
  work: 5,
  done: 9,
  sit: 5,
}

const FRAMES = 8

const sheets: Partial<Record<Motion, HTMLImageElement>> = {}
/** 섬에서 쓸 축소본 — 저해상도 캔버스에 그대로 올려도 뭉개지지 않게 미리 줄여둔다 */
const small: Partial<Record<Motion, HTMLCanvasElement>> = {}
let ready = false

export const isReady = () => ready

export const loadActor = async (smallHeight = 34): Promise<void> => {
  const names = Object.keys(FRAME) as Motion[]
  await Promise.all(
    names.map(
      (n) =>
        new Promise<void>((res) => {
          const img = new Image()
          img.onload = () => {
            sheets[n] = img

            const [fw, fh] = FRAME[n]
            const k = smallHeight / fh
            const c = document.createElement('canvas')
            c.width = Math.max(1, Math.round(fw * k)) * FRAMES
            c.height = Math.max(1, Math.round(fh * k))
            const cc = c.getContext('2d')!
            cc.imageSmoothingEnabled = true
            cc.imageSmoothingQuality = 'high'
            cc.drawImage(img, 0, 0, c.width, c.height)
            small[n] = c
            res()
          }
          img.onerror = () => res()
          img.src = `/anim/${n}.webp`
        }),
    ),
  )
  ready = true
}

/**
 * 색조. 그림이 한 벌뿐이라 팀원을 구분하려면 색을 덧입혀야 한다.
 * source-atop 으로 캐릭터 픽셀 위에만 옅게 올린다.
 */
const tintCache = new Map<string, HTMLCanvasElement>()

const tintedSheet = (m: Motion, color: string, pixel: boolean): CanvasImageSource | null => {
  const base = pixel ? small[m] : sheets[m]
  if (!base) return null
  const key = `${m}|${color}|${pixel ? 's' : 'l'}`
  const hit = tintCache.get(key)
  if (hit) return hit

  const w = pixel ? (base as HTMLCanvasElement).width : (base as HTMLImageElement).naturalWidth
  const h = pixel ? (base as HTMLCanvasElement).height : (base as HTMLImageElement).naturalHeight
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const cc = c.getContext('2d')!
  cc.drawImage(base, 0, 0)
  cc.globalCompositeOperation = 'source-atop'
  cc.globalAlpha = 0.38
  cc.fillStyle = color
  cc.fillRect(0, 0, w, h)
  tintCache.set(key, c)
  return c
}

export interface ActorDraw {
  motion: Motion
  /** 누적 시간(초). 프레임 번호를 뽑는 데 쓴다 */
  time: number
  /** 발밑 중심 */
  x: number
  y: number
  /** 그릴 인물 키(px) */
  height: number
  faceLeft?: boolean
  /** 섬처럼 저해상도 캔버스면 미리 줄여둔 그림을 쓴다 */
  pixel?: boolean
  /** 한 번만 재생하는 동작(작업 완료 등)이 끝났는지 알려준다 */
  once?: boolean
  alpha?: number
  /** 팀원 구분용 색조 */
  tint?: string
}

/** 한 번 재생 동작이 끝났는지 */
export const finished = (motion: Motion, time: number) => time * FPS[motion] >= FRAMES

export const drawActor = (c: CanvasRenderingContext2D, d: ActorDraw) => {
  const base = d.pixel ? small[d.motion] : sheets[d.motion]
  if (!base) return
  const src = d.tint ? tintedSheet(d.motion, d.tint, !!d.pixel) ?? base : base

  const [fw, fh] = FRAME[d.motion]
  const sheetFw = d.pixel ? (base as HTMLCanvasElement).width / FRAMES : fw
  const sheetFh = d.pixel ? (base as HTMLCanvasElement).height : fh

  let i = Math.floor(d.time * FPS[d.motion])
  i = d.once ? Math.min(i, FRAMES - 1) : i % FRAMES

  const k = d.height / fh
  const w = fw * k
  const h = fh * k
  const flip = !!d.faceLeft && SIDE[d.motion]

  c.save()
  if (d.alpha !== undefined) c.globalAlpha = d.alpha
  c.translate(Math.round(d.x), Math.round(d.y))
  if (flip) c.scale(-1, 1)
  c.drawImage(src, i * sheetFw, 0, sheetFw, sheetFh, -w / 2, -h, w, h)
  c.restore()
}

/** 걷는 중인지에 따라 동작을 고른다 */
export const motionFor = (moving: boolean, fast = false): Motion =>
  moving ? (fast ? 'run' : 'walk') : 'idle'
