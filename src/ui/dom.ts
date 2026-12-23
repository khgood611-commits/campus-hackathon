/** 아주 작은 DOM 헬퍼. 프레임워크 없이 화면을 갈아끼우기 위한 최소 도구. */

export const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  html = '',
): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (html) el.innerHTML = html
  return el
}

/** HTML에 사용자 입력을 넣을 때 이스케이프 */
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export const initials = (name: string) => name.trim().slice(0, 2)

export const timeText = (at: number) => {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export const pct = (v: number) => `${Math.round(v * 100)}%`
