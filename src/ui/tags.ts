import type * as THREE from 'three'
import { esc, pct } from './dom'
import { roleMeta } from '../state/roles'
import { memberProgress } from '../state/store'
import type { Member } from '../state/types'
import type { World } from '../scene/world'

/**
 * 캐릭터 머리 위 "상태창". 3D 좌표를 화면 좌표로 투영해 DOM으로 띄운다.
 * 카톡에서 얘기한 "무슨 작업 중 + 진척도 50%" 를 그대로 보여주는 부분.
 */
export class TagLayer {
  private layer: HTMLElement
  private nodes = new Map<string, HTMLElement>()

  constructor(layer: HTMLElement, private world: World) {
    this.layer = layer
  }

  sync(members: Member[]) {
    for (const m of members)
      if (!this.nodes.has(m.id)) {
        const el = document.createElement('div')
        el.className = 'tag'
        this.layer.appendChild(el)
        this.nodes.set(m.id, el)
      }
  }

  update(members: Member[], anchors: Map<string, THREE.Vector3>) {
    for (const m of members) {
      const el = this.nodes.get(m.id)
      const anchor = anchors.get(m.id)
      if (!el || !anchor) continue

      const p = this.world.project(anchor)
      if (!p.visible) {
        el.style.display = 'none'
        continue
      }
      el.style.display = 'block'
      el.style.left = `${p.x}px`
      el.style.top = `${p.y}px`

      const meta = m.role ? roleMeta(m.role) : undefined
      const mp = memberProgress(m.id)
      const ratio = mp.total ? mp.done / mp.total : 0
      const next = `
        <div class="bubble">${esc(m.status)}</div><br />
        <span class="who" style="border-color:${m.avatarColor}">
          <i style="width:7px;height:7px;border-radius:50%;background:${m.avatarColor};display:inline-block"></i>
          ${esc(m.name)}${meta ? ` · ${meta.emoji}` : ''}
        </span>
        <div class="bar statusbar"><i style="width:${pct(ratio)}"></i></div>
      `
      if (el.dataset.sig !== next) {
        el.innerHTML = next
        el.dataset.sig = next
      }
    }
  }
}
