import * as THREE from 'three'
import { ROLES, roleMeta } from '../state/roles'
import type { RoleKey } from '../state/types'

/**
 * 팀 작업실.
 *
 * 역할 7개를 원형으로 균등 배치하면 공간이 아니라 다이어그램처럼 읽혀서,
 * 실제 사무실처럼 구역을 나눴다.
 *
 *   창가 카운터   기획 · 디자인      (통창 보면서 작업)
 *   서쪽 벽 열    프론트 · 백 · 일정  (벽 붙은 개발 라인)
 *   동쪽 코너     PPT · 발표         (화이트보드 옆, 기피 업무 구역)
 *   중앙 남쪽     라운지            (러그 · 소파 · 커피테이블 = 토론 자리)
 *
 * 조명은 광원을 아끼고(하늘광 1 + 창문 키라이트 1 + 라운지 포인트 1) 나머지는
 * emissive 재질로 처리한다. 폰에서 포인트라이트 7개를 켜면 프레임이 떨어진다.
 */

export interface Desk {
  role: RoleKey
  /** 캐릭터가 앉는(서는) 자리 */
  seat: THREE.Vector3
  /** 이름표를 띄울 높이 */
  label: THREE.Vector3
  /** 이 역할의 진척도(0~1)를 모니터 화면에 반영 */
  setProgress: (v: number) => void
}

/** 캐릭터가 돌아다닐 수 있는 범위 (방은 직사각형) */
export const ROOM_BOUNDS = { x: 14, z: 10 }

const WALL_H = 4.2

/* ---------------- 재질 (한 번 만들어 재사용) ---------------- */

const mat = {
  floor: new THREE.MeshStandardMaterial({ color: '#1a2033', roughness: 0.9 }),
  carpet: new THREE.MeshStandardMaterial({ color: '#232c45', roughness: 1 }),
  wall: new THREE.MeshStandardMaterial({ color: '#141a2b', roughness: 1 }),
  deskTop: new THREE.MeshStandardMaterial({ color: '#2a3450', roughness: 0.55 }),
  metal: new THREE.MeshStandardMaterial({ color: '#19203a', roughness: 0.4, metalness: 0.5 }),
  frame: new THREE.MeshStandardMaterial({ color: '#0d1220', roughness: 0.6 }),
  fabric: new THREE.MeshStandardMaterial({ color: '#2d3a5c', roughness: 0.95 }),
  board: new THREE.MeshStandardMaterial({ color: '#e8edf7', roughness: 0.85 }),
  leaf: new THREE.MeshStandardMaterial({ color: '#2f6b52', roughness: 0.9 }),
  pot: new THREE.MeshStandardMaterial({ color: '#3b3028', roughness: 1 }),
  glass: new THREE.MeshStandardMaterial({
    color: '#8fb6ff',
    transparent: true,
    opacity: 0.08,
    roughness: 0.1,
    metalness: 0.2,
  }),
}

/* ---------------- 작은 부품들 ---------------- */

/** 책상 한 대 + 의자 + 모니터. 모니터 화면이 진척도 표시판이다. */
const makeDesk = (role: RoleKey): { group: THREE.Group; setProgress: (v: number) => void } => {
  const g = new THREE.Group()
  const color = roleMeta(role).color

  const top = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 1.3), mat.deskTop)
  top.position.y = 0.95
  top.castShadow = true
  top.receiveShadow = true
  g.add(top)

  // 다리 대신 측판 (폴리곤도 아끼고 가구처럼 보임)
  for (const sx of [-1.2, 1.2]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 1.2), mat.metal)
    side.position.set(sx, 0.47, 0)
    g.add(side)
  }

  // 모니터
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.35, 8), mat.frame)
  stand.position.set(0, 1.18, -0.42)
  g.add(stand)

  const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.92, 0.06), mat.frame)
  bezel.position.set(0, 1.78, -0.42)
  bezel.castShadow = true
  g.add(bezel)

  // 화면 — 진척도에 따라 밝아진다
  const screenMat = new THREE.MeshStandardMaterial({
    color: '#0b1020',
    emissive: new THREE.Color(color),
    emissiveIntensity: 0.3,
    roughness: 0.3,
  })
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 0.8), screenMat)
  screen.position.set(0, 1.78, -0.385)
  g.add(screen)

  // 화면 안의 진척도 바
  const barBg = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 0.1),
    new THREE.MeshBasicMaterial({ color: '#223', transparent: true, opacity: 0.8 }),
  )
  barBg.position.set(0, 1.5, -0.38)
  g.add(barBg)

  const barFillMat = new THREE.MeshBasicMaterial({ color })
  const barFill = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.1), barFillMat)
  barFill.position.set(0, 1.5, -0.375)
  g.add(barFill)

  // 키보드 · 머그 — 책상이 비어 보이지 않게
  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.3), mat.frame)
  kb.position.set(-0.1, 1.02, 0.15)
  g.add(kb)

  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.17, 10), mat.board)
  mug.position.set(0.85, 1.08, 0.2)
  g.add(mug)

  // 의자 (나중에 '앉기' 붙일 자리)
  const chair = new THREE.Group()
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.6), mat.fabric)
  pad.position.y = 0.5
  pad.castShadow = true
  chair.add(pad)
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.62, 0.09), mat.fabric)
  back.position.set(0, 0.85, 0.3)
  chair.add(back)
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 8), mat.metal)
  post.position.y = 0.25
  chair.add(post)
  chair.position.set(0, 0, 1.15)
  g.add(chair)

  const setProgress = (v: number) => {
    const t = THREE.MathUtils.clamp(v, 0, 1)
    screenMat.emissiveIntensity = 0.25 + t * 1.1
    barFill.scale.x = Math.max(0.001, t)
    // 왼쪽 끝 고정으로 차오르게
    barFill.position.x = -0.55 + (1.1 * t) / 2
  }
  setProgress(0)

  return { group: g, setProgress }
}

/** 화분 */
const makePlant = (): THREE.Group => {
  const g = new THREE.Group()
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.42, 10), mat.pot)
  pot.position.y = 0.21
  pot.castShadow = true
  g.add(pot)
  for (let i = 0; i < 5; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.1, 6), mat.leaf)
    const a = (i / 5) * Math.PI * 2
    leaf.position.set(Math.cos(a) * 0.14, 0.95, Math.sin(a) * 0.14)
    leaf.rotation.z = Math.cos(a) * 0.3
    leaf.rotation.x = Math.sin(a) * 0.3
    leaf.castShadow = true
    g.add(leaf)
  }
  return g
}

/** 라운지 소파 */
const makeSofa = (): THREE.Group => {
  const g = new THREE.Group()
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.45, 1.3), mat.fabric)
  base.position.y = 0.33
  base.castShadow = true
  base.receiveShadow = true
  g.add(base)
  const back = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.8, 0.28), mat.fabric)
  back.position.set(0, 0.85, 0.52)
  back.castShadow = true
  g.add(back)
  for (const sx of [-1.7, 1.7]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.55, 1.3), mat.fabric)
    arm.position.set(sx, 0.55, 0)
    arm.castShadow = true
    g.add(arm)
  }
  return g
}

/** 창밖 야경 — 건물과 창문 불빛을 각각 InstancedMesh 하나로 그린다 */
const buildSkyline = (scene: THREE.Scene) => {
  const COUNT = 26
  const buildings = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#0a0e1a', roughness: 1 }),
    COUNT,
  )
  const lightCount = COUNT * 6
  const windows = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 0.05),
    new THREE.MeshBasicMaterial({ color: '#ffd9a0' }),
    lightCount,
  )

  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const one = new THREE.Vector3(1, 1, 1)
  let wi = 0

  for (let i = 0; i < COUNT; i++) {
    const w = 2 + Math.random() * 3.6
    const hgt = 4 + Math.random() * 16
    const x = -34 + (i / COUNT) * 68 + (Math.random() - 0.5) * 2
    const z = -18 - Math.random() * 22

    m.compose(new THREE.Vector3(x, hgt / 2 - 1.2, z), q, new THREE.Vector3(w, hgt, w * 0.8))
    buildings.setMatrixAt(i, m)

    // 건물 앞면에 불 켜진 창 몇 개
    for (let k = 0; k < 6 && wi < lightCount; k++) {
      const lit = Math.random() > 0.45
      const lw = 0.28
      m.compose(
        new THREE.Vector3(
          x + (Math.random() - 0.5) * (w - 0.6),
          0.5 + Math.random() * (hgt - 1.5),
          z + (w * 0.8) / 2 + 0.03,
        ),
        q,
        lit ? new THREE.Vector3(lw, lw * 1.4, 1) : new THREE.Vector3(0.0001, 0.0001, 1),
      )
      windows.setMatrixAt(wi++, m)
    }
  }
  while (wi < lightCount) {
    m.compose(new THREE.Vector3(0, -50, 0), q, one)
    windows.setMatrixAt(wi++, m)
  }

  buildings.instanceMatrix.needsUpdate = true
  windows.instanceMatrix.needsUpdate = true
  scene.add(buildings, windows)
}

/* ---------------- 방 전체 ---------------- */

export const buildRoom = (scene: THREE.Scene): Desk[] => {
  const g = new THREE.Group()
  scene.add(g)

  const HX = ROOM_BOUNDS.x + 1 // 벽 위치
  const HZ = ROOM_BOUNDS.z + 1

  // 바닥
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2), mat.floor)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  g.add(floor)

  const grid = new THREE.GridHelper(HX * 2, Math.round(HX * 2), '#2a3550', '#202942')
  grid.position.y = 0.012
  const gm = grid.material as THREE.Material
  gm.transparent = true
  gm.opacity = 0.22
  g.add(grid)

  // 벽 — 북쪽(z-)은 통창, 나머지 3면은 벽
  const addWall = (w: number, x: number, z: number, ry: number) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, WALL_H, 0.3), mat.wall)
    wall.position.set(x, WALL_H / 2, z)
    wall.rotation.y = ry
    wall.receiveShadow = true
    g.add(wall)
  }
  addWall(HX * 2, 0, HZ, 0) // 남
  addWall(HZ * 2, -HX, 0, Math.PI / 2) // 서
  addWall(HZ * 2, HX, 0, Math.PI / 2) // 동

  // 통창 (북쪽) — 유리 + 창틀 기둥
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, WALL_H), mat.glass)
  glass.position.set(0, WALL_H / 2, -HZ)
  g.add(glass)
  for (let x = -HX; x <= HX; x += 3.75) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, WALL_H, 0.18), mat.frame)
    mullion.position.set(x, WALL_H / 2, -HZ)
    g.add(mullion)
  }
  const sill = new THREE.Mesh(new THREE.BoxGeometry(HX * 2, 0.22, 0.5), mat.frame)
  sill.position.set(0, 0.11, -HZ + 0.1)
  g.add(sill)

  buildSkyline(scene)

  // 천장 라인 조명 (실제 광원이 아니라 발광 재질)
  const stripMat = new THREE.MeshBasicMaterial({ color: '#cfe0ff' })
  for (const z of [-6, 0, 6]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(HX * 1.6, 0.08, 0.22), stripMat)
    strip.position.set(0, WALL_H - 0.25, z)
    g.add(strip)
  }

  /* ----- 책상 배치 ----- */

  const desks: Desk[] = []
  const place = (role: RoleKey, x: number, z: number, ry: number, seat: THREE.Vector3) => {
    const { group, setProgress } = makeDesk(role)
    group.position.set(x, 0, z)
    group.rotation.y = ry
    g.add(group)
    desks.push({ role, seat, label: new THREE.Vector3(seat.x, 2.6, seat.z), setProgress })
  }

  // 창가 카운터 — 통창을 보고 작업 (기획 · 디자인)
  const counter = new THREE.Mesh(new THREE.BoxGeometry(16, 0.12, 1.1), mat.deskTop)
  counter.position.set(0, 1.0, -HZ + 0.65)
  counter.castShadow = true
  counter.receiveShadow = true
  g.add(counter)
  place('planning', -4.5, -HZ + 1.6, 0, new THREE.Vector3(-4.5, 0, -HZ + 2.75))
  place('design', 4.5, -HZ + 1.6, 0, new THREE.Vector3(4.5, 0, -HZ + 2.75))

  // 서쪽 벽 개발 라인 (프론트 · 백 · 일정)
  place('frontend', -HX + 1.6, -4.5, Math.PI / 2, new THREE.Vector3(-HX + 3.2, 0, -4.5))
  place('backend', -HX + 1.6, 0, Math.PI / 2, new THREE.Vector3(-HX + 3.2, 0, 0))
  place('pm', -HX + 1.6, 4.5, Math.PI / 2, new THREE.Vector3(-HX + 3.2, 0, 4.5))

  // 동쪽 코너 — 기피 업무 구역 (PPT · 발표), 화이트보드 옆
  place('deck', HX - 1.6, -4, -Math.PI / 2, new THREE.Vector3(HX - 3.2, 0, -4))
  place('present', HX - 1.6, 0.5, -Math.PI / 2, new THREE.Vector3(HX - 3.2, 0, 0.5))

  /* ----- 화이트보드 (동쪽 벽) ----- */
  const boardGroup = new THREE.Group()
  boardGroup.position.set(HX - 0.2, 2.2, 6)
  boardGroup.rotation.y = -Math.PI / 2
  g.add(boardGroup)

  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.8, 0.12), mat.frame)
  boardGroup.add(boardFrame)
  const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 2.5), mat.board)
  boardFace.position.z = 0.07
  boardGroup.add(boardFace)

  // 포스트잇 — 역할 색을 그대로 써서 화이트보드가 팀 보드처럼 읽히게
  ROLES.forEach((r, i) => {
    const note = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.42),
      new THREE.MeshBasicMaterial({ color: r.color }),
    )
    note.position.set(-1.9 + (i % 4) * 0.62, 0.62 - Math.floor(i / 4) * 0.62, 0.08)
    boardGroup.add(note)
  })

  /* ----- 라운지 (중앙 남쪽) — 토론 자리 ----- */
  const rug = new THREE.Mesh(new THREE.CircleGeometry(4.2, 40), mat.carpet)
  rug.rotation.x = -Math.PI / 2
  rug.position.set(2, 0.02, 6)
  rug.receiveShadow = true
  g.add(rug)

  const sofa = makeSofa()
  sofa.position.set(2, 0, 9.1)
  g.add(sofa)

  const table = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.0, 0.42, 20), mat.deskTop)
  table.position.set(2, 0.21, 5.9)
  table.castShadow = true
  table.receiveShadow = true
  g.add(table)

  // 테이블 위 노트북 느낌의 판 하나
  const laptop = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 0.5), mat.frame)
  laptop.position.set(2, 0.44, 5.9)
  g.add(laptop)

  /* ----- 화분 · 서류 박스 ----- */
  for (const [x, z] of [
    [-HX + 1.2, HZ - 1.4],
    [HX - 1.3, HZ - 1.4],
    [-2.5, -HZ + 2.6],
    [8.5, 7.5],
  ] as [number, number][]) {
    const p = makePlant()
    p.position.set(x, 0, z)
    g.add(p)
  }

  for (let i = 0; i < 3; i++) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.6), mat.pot)
    box.position.set(-7 + i * 0.95, 0.3 + (i === 1 ? 0.6 : 0), HZ - 1.5)
    box.rotation.y = (Math.random() - 0.5) * 0.4
    box.castShadow = true
    g.add(box)
  }

  return desks
}
