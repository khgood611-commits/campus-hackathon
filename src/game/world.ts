/**
 * 바깥 — 세 섬 지도.
 *
 * 지형을 코드로 그리던 걸 걷어내고 Mogak-Rooms 의 일러스트 한 장을 배경으로 깐다.
 * 그림에는 충돌 정보가 없으니, 빌드할 때 물 색을 흘려 넣어 만들어 둔 흑백 마스크
 * (public/atlas-mask.png) 를 읽어서 걸어다닐 수 있는 곳을 판정한다.
 */

export const W = 1536
export const H = 1024

/** 마스크는 원본보다 작게 구워뒀다. 좌표를 이 비율로 줄여서 찍어본다 */
const MASK_W = 384
const MASK_H = 256

export interface Place {
  /** 문 앞 바닥 (캐릭터가 서는 자리) */
  x: number
  y: number
  name: string
  id: string
  desc: string
  /** 이름표를 띄울 높이 */
  labelY: number
}

export const PLACES: Place[] = [
  {
    id: 'room',
    name: '내 방',
    x: 332,
    y: 366,
    labelY: 196,
    desc: '레벨과 해금, 캐릭터 꾸미기, 트로피를 보관하는 곳이에요.',
  },
  {
    id: 'studio',
    name: '팀 작업실',
    x: 1198,
    y: 372,
    labelY: 196,
    desc: '팀이 고른 공간으로 들어가 작업·회의·자료를 모읍니다.',
  },
  {
    id: 'guide',
    name: '안내 표지판',
    x: 768,
    y: 588,
    labelY: 520,
    desc: '왼쪽 섬은 내 방, 오른쪽 섬은 팀 작업실이에요.',
  },
]

/* ---------------- 로딩 ---------------- */

let atlas: HTMLImageElement | null = null
let maskData: Uint8ClampedArray | null = null

export const loadWorld = async (): Promise<void> => {
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = rej
    i.src = '/atlas.webp'
  })
  atlas = img

  const m = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = rej
    i.src = '/atlas-mask.png'
  })
  const c = document.createElement('canvas')
  c.width = MASK_W
  c.height = MASK_H
  const cc = c.getContext('2d', { willReadFrequently: true })!
  cc.drawImage(m, 0, 0, MASK_W, MASK_H)
  maskData = cc.getImageData(0, 0, MASK_W, MASK_H).data
}

export const atlasImage = () => atlas

/* ---------------- 충돌 ---------------- */

/** 그 지점이 땅인지 (마스크가 흰색인지) */
export const isLand = (x: number, y: number): boolean => {
  if (!maskData) return true
  const mx = Math.round((x / W) * MASK_W)
  const my = Math.round((y / H) * MASK_H)
  if (mx < 0 || my < 0 || mx >= MASK_W || my >= MASK_H) return false
  return maskData[(my * MASK_W + mx) * 4] > 127
}

/**
 * 캐릭터가 설 수 있는 자리인지.
 * 발 주변을 같이 확인해야 다리 난간이나 물가에 반쯤 걸치지 않는다.
 */
export const canWalk = (x: number, y: number): boolean =>
  isLand(x, y) && isLand(x - 10, y) && isLand(x + 10, y) && isLand(x, y - 6) && isLand(x, y + 6)

/** 지도 한가운데 광장. 시작 지점이자 '시작점' 버튼이 돌려보내는 곳 */
export const SPAWN = { x: 768, y: 640 }
