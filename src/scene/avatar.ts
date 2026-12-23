import * as THREE from 'three'
import { ROOM_BOUNDS } from './room'

/** 간단한 캡슐+구 캐릭터. 머리 위 이름표/말풍선은 DOM으로 따로 붙인다. */
export class Avatar {
  group = new THREE.Group()
  /** 이름표를 붙일 머리 위 지점 */
  anchor = new THREE.Vector3()
  target = new THREE.Vector3()
  private head: THREE.Mesh
  private bob = Math.random() * Math.PI * 2

  constructor(color: string, pos: THREE.Vector3) {
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.38, 0.7, 6, 16),
      new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.05 }),
    )
    body.position.y = 0.75
    body.castShadow = true
    this.group.add(body)

    this.head = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 20, 16),
      new THREE.MeshStandardMaterial({ color: '#f2e6d8', roughness: 0.7 }),
    )
    this.head.position.y = 1.45
    this.head.castShadow = true
    this.group.add(this.head)

    // 발밑 글로우 — 누가 어디 있는지 바로 보이게
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, side: THREE.DoubleSide }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.03
    this.group.add(ring)

    this.group.position.copy(pos)
    this.target.copy(pos)
  }

  /** 목표 지점으로 부드럽게 이동 + 걸을 때 살짝 들썩 */
  update(dt: number) {
    const p = this.group.position
    const d = this.target.clone().sub(p)
    const dist = d.length()
    if (dist > 0.02) {
      const step = Math.min(dist, dt * 4.5)
      p.add(d.normalize().multiplyScalar(step))
      this.group.rotation.y = Math.atan2(d.x, d.z)
      this.bob += dt * 12
      this.head.position.y = 1.45 + Math.sin(this.bob) * 0.04
    } else {
      this.bob += dt * 2
      this.head.position.y = 1.45 + Math.sin(this.bob) * 0.015
    }
    p.x = THREE.MathUtils.clamp(p.x, -ROOM_BOUNDS.x, ROOM_BOUNDS.x)
    p.z = THREE.MathUtils.clamp(p.z, -ROOM_BOUNDS.z, ROOM_BOUNDS.z)
    this.anchor.set(p.x, 2.15, p.z)
  }

  moveBy(dx: number, dz: number) {
    this.target.set(this.group.position.x + dx, 0, this.group.position.z + dz)
  }

  moveTo(v: THREE.Vector3) {
    this.target.copy(v)
  }
}
