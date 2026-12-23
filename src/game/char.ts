import { INK, ellipse as D, rect as R } from './world'

type Ctx = CanvasRenderingContext2D

/**
 * 고양이 캐릭터. TeamFit-Walk 의 그리기 코드를 색만 바깥에서 받도록 바꿨다.
 * 레벨 해금으로 털·옷·목도리 색을 갈아끼운다.
 */

export interface CatLook {
  fur: string
  furShade: string
  body: string
  bodyLight: string
  scarf: string
  scarfLight: string
  /** 해금 전에는 없음 */
  hat?: string
}

export const DEFAULT_CAT: CatLook = {
  fur: '#fff9df',
  furShade: '#ffb77a',
  body: '#2e72be',
  bodyLight: '#64beea',
  scarf: '#d54a49',
  scarfLight: '#ff8364',
}

export const FUR_COLORS = ['#fff9df', '#ffd9a0', '#d7c4a8', '#9fb6d8', '#f3b8c6', '#b9a7d6']
export const BODY_COLORS = ['#2e72be', '#3f9e62', '#b04460', '#d08a2a', '#6b5ca8', '#2f8f8a']
export const SCARF_COLORS = ['#d54a49', '#2f7d55', '#655092', '#21888e', '#e0a21f']
export const HAT_COLORS = ['#b5503c', '#4e7fb5', '#63b24a', '#f6c93e', '#7a5ca8']

/**
 * dir: 0 = 정면, 2 = 뒷모습, -1/1 = 좌/우
 * step: -1~1 (걸음 위상). 0 이면 멈춘 자세.
 */
export const drawCat = (c: Ctx, x: number, y: number, dir: number, step: number, look: CatLook) => {
  const a = Math.round(x)
  const b = Math.round(y)
  const f = b - Math.round(Math.abs(step) * 2)
  const eye = dir === 2 ? 0 : dir

  // 그림자
  D(c, a, b, 10, 3, '#72395955')

  // 뒷다리
  for (const i of [-1, 1]) {
    R(c, a + i * 4 - 2, b - 6 - Math.round(step * i * 2), 5, 6, INK)
    R(c, a + i * 4 - 1, b - 5 - Math.round(step * i * 2), 3, 4, '#efe4d2')
  }

  // 몸통 (옷)
  R(c, a - 8, f - 13, 17, 10, INK)
  R(c, a - 6, f - 12, 13, 8, look.body)
  R(c, a - 4, f - 10, 8, 5, look.bodyLight)

  // 귀
  for (const i of [-1, 1]) {
    const A = a + i * 6
    R(c, A - 3, f - 25, 6, 8, INK)
    R(c, A - 2, f - 24, 4, 7, look.fur)
    R(c, A - 1, f - 23, 2, 5, '#eb877d')
  }

  // 머리
  R(c, a - 9, f - 21, 19, 10, INK)
  R(c, a - 7, f - 22, 15, 13, INK)
  R(c, a - 8, f - 20, 17, 8, look.fur)
  R(c, a - 6, f - 21, 13, 10, look.fur)
  R(c, a - 7, f - 21, 6, 3, look.furShade)

  // 목도리
  R(c, a - 7, f - 11, 15, 3, look.scarf)
  R(c, a - 6, f - 11, 9, 2, look.scarfLight)

  if (dir !== 2) {
    // 눈 · 볼 · 코
    for (const i of [-1, 1]) {
      R(c, a + i * 4 + eye * 2 - 1, f - 18, 2, 3, INK)
      R(c, a + i * 5 + eye - 1, f - 14, 3, 1, '#ff9688')
    }
    R(c, a + eye * 2, f - 15, 2, 1, '#b8625c')
  } else {
    // 뒷모습 — 꼬리
    R(c, a - 5, f - 10, 11, 7, '#673947')
    R(c, a - 4, f - 9, 9, 5, '#ce8043')
    R(c, a - 1, f - 8, 3, 2, '#ffe47b')
  }

  if (look.hat) {
    R(c, a - 9, f - 26, 19, 3, INK)
    R(c, a - 8, f - 25, 17, 2, look.hat)
    R(c, a - 5, f - 30, 11, 5, INK)
    R(c, a - 4, f - 29, 9, 4, look.hat)
  }
}
