import * as THREE from 'three'
import './style.css'

import { createWorld } from './scene/world'
import { buildRoom, type Desk } from './scene/room'
import { Avatar } from './scene/avatar'
import { createInput } from './scene/controls'
import { TagLayer } from './ui/tags'
import { renderLanding } from './ui/landing'
import { renderSurvey } from './ui/survey'
import { renderAssign } from './ui/assignView'
import { renderWorkspace } from './ui/workspace'
import { roleMeta } from './state/roles'
import { allTasks, me, setStatus, state, subscribe, subProgress } from './state/store'

const stage = document.getElementById('stage')!
const tagsEl = document.getElementById('tags')!
const app = document.getElementById('app')!

/* ---------------- 3D 작업실 ---------------- */

const world = createWorld(stage)
const desks: Desk[] = buildRoom(world.scene)
const input = createInput()
const tagLayer = new TagLayer(tagsEl, world)

const avatars = new Map<string, Avatar>()
const anchors = new Map<string, THREE.Vector3>()

state.members.forEach((m, i) => {
  const a = (i / state.members.length) * Math.PI * 2
  const pos = new THREE.Vector3(Math.cos(a) * 3, 0, Math.sin(a) * 3)
  const av = new Avatar(m.avatarColor, pos)
  world.scene.add(av.group)
  avatars.set(m.id, av)
  anchors.set(m.id, av.anchor)
})
tagLayer.sync(state.members)

/** 팀원(NPC)들은 가끔 자기 역할 책상 근처를 어슬렁거린다 */
let wanderTimer = 0
const wander = () => {
  for (const m of state.members) {
    if (m.isMe) continue
    const av = avatars.get(m.id)
    if (!av) continue
    const desk = desks.find((d) => d.role === m.role)
    const base = desk ? desk.seat : new THREE.Vector3()
    av.moveTo(
      new THREE.Vector3(
        base.x + (Math.random() - 0.5) * 2.4,
        0,
        base.z + (Math.random() - 0.5) * 2.4,
      ),
    )
  }
}

/** 카메라는 내 캐릭터를 비스듬히 따라간다 */
const camTarget = new THREE.Vector3()
const camOffset = new THREE.Vector3(0, 11.5, 13)

world.onFrame((dt) => {
  const myAvatar = avatars.get(me().id)

  if (state.screen === 'workspace' && myAvatar) {
    const speed = 6
    if (input.x || input.z) myAvatar.moveBy(input.x * speed * dt * 2.2, input.z * speed * dt * 2.2)

    if (input.consumeInteract()) {
      const near = desks
        .map((d) => ({ d, dist: d.seat.distanceTo(myAvatar.group.position) }))
        .sort((a, b) => a.dist - b.dist)[0]
      if (near && near.dist < 2.6) {
        const meta = roleMeta(near.d.role)
        const task = allTasks().find((t) => !t.done && t.ownerId === me().id)
        setStatus(task ? `${task.title} 하는 중` : `${meta.label} 자리에서 작업 중`)
      } else {
        setStatus('잠깐 쉬는 중 ☕')
      }
    }
  }

  for (const [id, av] of avatars) {
    av.update(dt)
    anchors.set(id, av.anchor)
  }

  // 책상 모니터 밝기로 해당 역할의 진척도를 보여준다
  for (const d of desks) {
    const subs = state.project.topics.flatMap((t) => t.subs).filter((s) => s.role === d.role)
    const avg = subs.length ? subs.reduce((a, s) => a + subProgress(s.id), 0) / subs.length : 0
    d.panel.material.opacity = 0.2 + avg * 0.7
  }

  if (myAvatar) {
    camTarget.lerp(myAvatar.group.position.clone().add(camOffset), 1 - Math.pow(0.001, dt))
    world.camera.position.copy(camTarget)
    world.camera.lookAt(myAvatar.group.position.x, 1, myAvatar.group.position.z)
  }

  if (state.screen === 'workspace') tagLayer.update(state.members, anchors)
  else tagsEl.style.opacity = '0'

  wanderTimer -= dt
  if (wanderTimer <= 0) {
    wanderTimer = 4 + Math.random() * 4
    wander()
  }
})

world.start()

/* ---------------- 화면 라우팅 ---------------- */

const render = () => {
  app.innerHTML = ''
  tagsEl.style.opacity = state.screen === 'workspace' ? '1' : '0'

  switch (state.screen) {
    case 'landing':
      app.appendChild(renderLanding())
      break
    case 'survey':
      app.appendChild(renderSurvey())
      break
    case 'assign':
      app.appendChild(renderAssign())
      break
    case 'workspace': {
      app.appendChild(renderWorkspace())
      const stick = document.getElementById('joystick')
      if (stick) input.attachJoystick(stick)
      break
    }
  }
}

subscribe(render)
render()

