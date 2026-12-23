import * as THREE from 'three'

export interface World {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  /** 매 프레임 호출될 콜백 등록 */
  onFrame: (fn: (dt: number) => void) => void
  /** 월드 좌표를 화면 픽셀 좌표로 투영 (이름표 붙일 때 사용) */
  project: (v: THREE.Vector3) => { x: number; y: number; visible: boolean }
  start: () => void
}

export const createWorld = (mount: HTMLElement): World => {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#0b0f1a')
  // 창밖 야경까지 보여야 해서 안개는 멀리서만 걸리게 한다
  scene.fog = new THREE.Fog('#0b0f1a', 38, 120)

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200)
  camera.position.set(0, 12, 14)

  // 폰에서는 해상도와 그림자 품질을 낮춘다 (3x 디스플레이를 그대로 그리면 프레임이 떨어짐)
  const mobile = matchMedia('(hover: none)').matches || innerWidth < 860

  const renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap
  mount.appendChild(renderer.domElement)

  // 조명: 밤 작업실 느낌 — 차가운 환경광 + 따뜻한 책상 조명
  scene.add(new THREE.HemisphereLight('#6f8bd0', '#0a0d16', 1.1))

  // 키라이트는 통창(북쪽) 방향에서 들어온다
  const key = new THREE.DirectionalLight('#dfe8ff', 1.6)
  key.position.set(5, 15, -20)
  key.castShadow = true
  key.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024)
  key.shadow.camera.left = -20
  key.shadow.camera.right = 20
  key.shadow.camera.top = 20
  key.shadow.camera.bottom = -20
  key.shadow.camera.far = 60
  scene.add(key)

  // 라운지(소파 · 러그) 쪽 따뜻한 조명
  const warm = new THREE.PointLight('#ffb86b', 45, 24, 2)
  warm.position.set(2, 3.2, 7)
  scene.add(warm)

  const resize = () => {
    const w = mount.clientWidth || innerWidth
    const h = mount.clientHeight || innerHeight
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
  }
  resize()
  addEventListener('resize', resize)

  const frameFns: ((dt: number) => void)[] = []
  const clock = new THREE.Clock()
  let running = false

  const loop = () => {
    const dt = Math.min(clock.getDelta(), 0.05)
    for (const fn of frameFns) fn(dt)
    renderer.render(scene, camera)
  }

  const project = (v: THREE.Vector3) => {
    const p = v.clone().project(camera)
    return {
      x: (p.x * 0.5 + 0.5) * renderer.domElement.clientWidth,
      y: (-p.y * 0.5 + 0.5) * renderer.domElement.clientHeight,
      visible: p.z < 1,
    }
  }

  return {
    scene,
    camera,
    renderer,
    onFrame: (fn) => frameFns.push(fn),
    project,
    start: () => {
      if (running) return
      running = true
      renderer.setAnimationLoop(loop)
    },
  }
}
