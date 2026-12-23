/**
 * 픽셀 아트 기반.
 *
 * 그림 에셋이 없어서 타일·캐릭터·건물을 전부 코드로 그린 뒤 캔버스에 구워둔다.
 * 한 번 구워두면 그 뒤로는 drawImage로 복사만 하므로 매 프레임 비용이 거의 없다.
 *
 * 색은 레퍼런스(벚꽃 마을 / 떠 있는 섬 마을)에서 뽑았다.
 */

export const TILE = 16

export const PAL = {
  // 잔디
  grass: '#63b24a',
  grassLight: '#7cc95e',
  grassDark: '#48913a',
  grassDeep: '#35722c',

  // 흙길 · 돌길
  path: '#e9dba4',
  pathLight: '#f4ebc2',
  pathDark: '#d2bf86',
  stone: '#9b94b4',
  stoneDark: '#7d7697',
  stoneLight: '#b5aecd',

  // 물
  water: '#2bb6d8',
  waterLight: '#5ad3ea',
  waterDark: '#1d8fb4',

  // 나무
  leaf: '#3f8f4f',
  leafLight: '#55ab60',
  leafDark: '#2c6b3c',
  blossom: '#e46a9d',
  blossomLight: '#f38fba',
  blossomDark: '#c04f80',
  trunk: '#7a5133',
  trunkDark: '#5c3b25',

  // 건물
  wood: '#c99a5b',
  woodLight: '#e0b77a',
  woodDark: '#9c7342',
  roof: '#b5503c',
  roofLight: '#d16a51',
  roofDark: '#8a3a2c',
  plaster: '#e8dcc4',
  door: '#4a6fa5',
  doorDark: '#36558a',
  window: '#ffd98a',

  // 기타
  white: '#ffffff',
  cloud: '#f3f8ff',
  shadow: 'rgba(28, 36, 24, 0.22)',
  outline: '#2b2a3a',
  flowerA: '#f6e05e',
  flowerB: '#f6a5c0',
  flowerC: '#ffffff',
} as const

/** 투명 배경의 오프스크린 캔버스 + 픽셀 보존 컨텍스트 */
export const makeCanvas = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  return { canvas: c, ctx }
}

/** 점 하나 (= 픽셀 하나) */
export const px = (ctx: CanvasRenderingContext2D, x: number, y: number, color: string) => {
  ctx.fillStyle = color
  ctx.fillRect(x, y, 1, 1)
}

/** 사각형 */
export const rect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) => {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}

/** 결정적 난수 — 같은 좌표는 항상 같은 값이라 타일 무늬가 프레임마다 떨리지 않는다 */
export const hash = (x: number, y: number, seed = 0): number => {
  let h = x * 374761393 + y * 668265263 + seed * 1442695040888963407
  h = (h ^ (h >>> 13)) * 1274126177
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** 외곽선 — 스프라이트가 배경에 묻히지 않게 */
export const outline = (ctx: CanvasRenderingContext2D, w: number, h: number, color = PAL.outline) => {
  const src = ctx.getImageData(0, 0, w, h)
  const out = ctx.createImageData(w, h)
  out.data.set(src.data)
  const alphaAt = (x: number, y: number) =>
    x < 0 || y < 0 || x >= w || y >= h ? 0 : src.data[(y * w + x) * 4 + 3]

  const c = document.createElement('canvas')
  c.width = 1
  c.height = 1
  const cc = c.getContext('2d')!
  cc.fillStyle = color
  cc.fillRect(0, 0, 1, 1)
  const [r, g, b] = cc.getImageData(0, 0, 1, 1).data

  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      if (src.data[i + 3] > 0) continue
      const near =
        alphaAt(x - 1, y) > 0 || alphaAt(x + 1, y) > 0 || alphaAt(x, y - 1) > 0 || alphaAt(x, y + 1) > 0
      if (near) {
        out.data[i] = r
        out.data[i + 1] = g
        out.data[i + 2] = b
        out.data[i + 3] = 255
      }
    }
  ctx.putImageData(out, 0, 0)
}
