/** 키보드(WASD/화살표) + 모바일 가상 조이스틱 입력을 하나의 벡터로 모은다. */
export interface Input {
  /** -1~1 */
  x: number
  z: number
  /** 상호작용 키(E / 조이스틱 탭)가 눌린 프레임인지 */
  consumeInteract: () => boolean
  attachJoystick: (el: HTMLElement) => void
}

export const createInput = (): Input => {
  const keys = new Set<string>()
  let interact = false
  const stick = { x: 0, z: 0 }

  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault()
    if (e.key === 'e' || e.key === 'E' || e.key === 'ㄷ') interact = true
    keys.add(e.key.toLowerCase())
  })
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()))
  addEventListener('blur', () => keys.clear())

  const input: Input = {
    get x() {
      let v = stick.x
      if (keys.has('a') || keys.has('arrowleft')) v -= 1
      if (keys.has('d') || keys.has('arrowright')) v += 1
      return Math.max(-1, Math.min(1, v))
    },
    get z() {
      let v = stick.z
      if (keys.has('w') || keys.has('arrowup')) v -= 1
      if (keys.has('s') || keys.has('arrowdown')) v += 1
      return Math.max(-1, Math.min(1, v))
    },
    consumeInteract() {
      const was = interact
      interact = false
      return was
    },
    attachJoystick(el) {
      const knob = el.querySelector<HTMLElement>('.knob')!
      let id: number | null = null
      const center = { x: 0, y: 0 }
      const radius = 44

      const set = (cx: number, cy: number) => {
        let dx = cx - center.x
        let dy = cy - center.y
        const len = Math.hypot(dx, dy)
        if (len > radius) {
          dx = (dx / len) * radius
          dy = (dy / len) * radius
        }
        knob.style.transform = `translate(${dx}px, ${dy}px)`
        stick.x = dx / radius
        stick.z = dy / radius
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
        if (id !== e.pointerId) return
        set(e.clientX, e.clientY)
      })
      const end = () => {
        id = null
        stick.x = 0
        stick.z = 0
        knob.style.transform = 'translate(0,0)'
      }
      el.addEventListener('pointerup', end)
      el.addEventListener('pointercancel', end)
    },
  }
  return input
}
