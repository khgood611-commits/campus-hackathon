import * as THREE from 'three'
import { ROLES } from '../state/roles'
import type { RoleKey } from '../state/types'

export interface Desk {
  role: RoleKey
  /** 앉는 자리 (캐릭터가 서는 위치) */
  seat: THREE.Vector3
  /** 책상 위 홀로그램 패널 — 진척도를 색으로 보여준다 */
  panel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  label: THREE.Vector3
}

export const ROOM_HALF = 13

/** 역할 수만큼 책상을 원형으로 배치한 작업실을 만든다. */
export const buildRoom = (scene: THREE.Scene): Desk[] => {
  const g = new THREE.Group()
  scene.add(g)

  // 바닥
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM_HALF * 2, ROOM_HALF * 2),
    new THREE.MeshStandardMaterial({ color: '#141a2b', roughness: 0.95, metalness: 0 }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  g.add(floor)

  // 바닥 그리드 (격자 느낌)
  const grid = new THREE.GridHelper(ROOM_HALF * 2, ROOM_HALF * 2, '#2a3550', '#1e2740')
  grid.position.y = 0.01
  ;(grid.material as THREE.Material).transparent = true
  ;(grid.material as THREE.Material).opacity = 0.35
  g.add(grid)

  // 벽 4면 (낮게)
  const wallMat = new THREE.MeshStandardMaterial({ color: '#101524', roughness: 1 })
  const wallGeo = new THREE.BoxGeometry(ROOM_HALF * 2, 3.2, 0.4)
  const walls: [number, number, number][] = [
    [0, 1.6, -ROOM_HALF],
    [0, 1.6, ROOM_HALF],
  ]
  for (const [x, y, z] of walls) {
    const w = new THREE.Mesh(wallGeo, wallMat)
    w.position.set(x, y, z)
    w.receiveShadow = true
    g.add(w)
  }
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(wallGeo, wallMat)
    w.position.set(sx * ROOM_HALF, 1.6, 0)
    w.rotation.y = Math.PI / 2
    w.receiveShadow = true
    g.add(w)
  }

  // 가운데 러그 — 토론 자리
  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 48),
    new THREE.MeshStandardMaterial({ color: '#1b2238', roughness: 1 }),
  )
  rug.rotation.x = -Math.PI / 2
  rug.position.y = 0.02
  rug.receiveShadow = true
  g.add(rug)

  // 역할별 책상
  const desks: Desk[] = []
  const radius = 8.2
  ROLES.forEach((role, i) => {
    const a = (i / ROLES.length) * Math.PI * 2
    const x = Math.cos(a) * radius
    const z = Math.sin(a) * radius

    const deskGroup = new THREE.Group()
    deskGroup.position.set(x, 0, z)
    deskGroup.lookAt(0, 0, 0)
    g.add(deskGroup)

    const top = new THREE.Mesh(
      new THREE.BoxGeometry(3, 0.16, 1.4),
      new THREE.MeshStandardMaterial({ color: '#232c45', roughness: 0.6, metalness: 0.1 }),
    )
    top.position.y = 0.95
    top.castShadow = true
    top.receiveShadow = true
    deskGroup.add(top)

    for (const sx of [-1.3, 1.3])
      for (const sz of [-0.55, 0.55]) {
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 0.95, 0.12),
          new THREE.MeshStandardMaterial({ color: '#192033' }),
        )
        leg.position.set(sx, 0.47, sz)
        deskGroup.add(leg)
      }

    // 모니터
    const mon = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.9, 0.08),
      new THREE.MeshStandardMaterial({ color: '#0e1322', roughness: 0.4 }),
    )
    mon.position.set(0, 1.55, -0.35)
    mon.castShadow = true
    deskGroup.add(mon)

    // 모니터 화면 = 진척도 패널 (색으로 상태 표시)
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(1.38, 0.78),
      new THREE.MeshBasicMaterial({ color: role.color, transparent: true, opacity: 0.55 }),
    )
    panel.position.set(0, 1.55, -0.3)
    deskGroup.add(panel)

    // 책상 조명
    const lamp = new THREE.PointLight(role.color, 6, 7, 2)
    lamp.position.set(0, 1.9, 0)
    deskGroup.add(lamp)

    const seat = new THREE.Vector3(x * 0.78, 0, z * 0.78)
    desks.push({ role: role.key, seat, panel, label: new THREE.Vector3(x, 2.5, z) })
  })

  return desks
}
