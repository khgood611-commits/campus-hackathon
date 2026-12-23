import './style.css'

import { loadActor } from './game/actor'
import { createGame, type Game } from './game/engine'
import { loadWorld } from './game/world'
import { ROOMS, createRoom, type Room } from './game/interior'
import { myRoomSpace, teamSpace, type Interactable } from './game/spaces'
import type { Place } from './game/world'
import { renderLanding } from './ui/landing'
import { renderSurvey } from './ui/survey'
import { renderAssign } from './ui/assignView'
import { facilityPanel, placePanel, renderWorkspace } from './ui/workspace'
import { allTasks, state, subscribe } from './state/store'
import { load } from './state/progress'

const stage = document.getElementById('stage')!
const app = document.getElementById('app')!
document.getElementById('tags')?.remove()

let game: Game | null = null
let room: Room | null = null
let near: Place | null = null
let inside: Place | null = null
let facility: Interactable | null = null
let openId: string | null = null
let dlg: HTMLDialogElement | null = null
let doneCount = 0

/* ---------------- 패널(모달) — 기존 패널을 그대로 재사용한다 ---------------- */

const fillDialog = () => {
  if (!dlg || !openId) return
  const panel = room ? facilityPanel(openId) : placePanel(openId)
  dlg.replaceChildren()

  const head = document.createElement('header')
  const where = room ? (inside?.id === 'room' ? '내 방' : ROOMS[state.project.room]) : '봄섬'
  head.innerHTML = `<small>모각팀플 · ${where}</small><h2>${panel.title}</h2>`
  dlg.appendChild(head)

  const scroll = document.createElement('div')
  scroll.className = 'dlg-body'
  scroll.appendChild(panel.body)
  dlg.appendChild(scroll)

  const close = document.createElement('button')
  close.className = 'wide close'
  close.textContent = '닫기'
  close.onclick = () => dlg?.close()
  dlg.appendChild(close)
}

const openPanel = (id: string) => {
  if (dlg) return
  openId = id
  dlg = document.createElement('dialog')
  dlg.className = 'place-dlg'
  document.body.appendChild(dlg)
  fillDialog()
  dlg.addEventListener('close', () => {
    dlg?.remove()
    dlg = null
    openId = null
    // 패널을 닫아도 앉은 자세는 유지한다
    if (room) room.setPaused(false)
    else {
      inside = null
      render()
    }
  })
  // 팝업을 쓰는 동안에는 캐릭터가 움직이지 않는다
  room?.setPaused(true)
  dlg.showModal()
}

/* ---------------- 섬 <-> 공간 ---------------- */

const enterBuilding = async () => {
  const p = game?.current()
  if (!p || room) return
  inside = p

  if (p.id === 'guide') {
    openPanel('guide')
    render()
    return
  }

  const space =
    p.id === 'room'
      ? await myRoomSpace()
      : teamSpace(
          state.project.room,
          ROOMS[state.project.room],
          state.members.filter((m) => !m.isMe).map((m) => m.id),
        )

  game?.setHidden(true)
  room = createRoom(stage, space)
  room.onNear((it) => {
    facility = it
    render()
  })
  facility = room.current()
  render()
}

const leaveBuilding = () => {
  dlg?.close()
  if (room) {
    room.destroy()
    room = null
    game?.setHidden(false)
  }
  inside = null
  facility = null
  render()
}

/** E / 화면 버튼 — 공간 안에서는 가장 가까운 시설물, 섬에서는 건물 */
const act = () => {
  if (room) {
    const action = room.interact()
    if (action) openPanel(action)
    render()
    return
  }
  void enterBuilding()
}

/* ---------------- 게임 ---------------- */

const ensureGame = async () => {
  if (game) return
  load()
  doneCount = allTasks().filter((t) => t.done).length
  await Promise.all([loadActor(96), loadWorld()])
  game = createGame(stage)
  game.onNear((p) => {
    near = p
    render()
  })

  // 키 반복(누르고 있기)으로 여러 번 실행되지 않게 keydown 한 번만 받는다
  let eHeld = false
  addEventListener('keydown', (e) => {
    if (state.screen !== 'workspace') return
    const el = e.target as HTMLElement | null
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return
    if (dlg?.open) return
    const k = e.key.toLowerCase()
    if (k === 'e' || k === 'enter') {
      e.preventDefault()
      if (eHeld) return
      eHeld = true
      act()
    } else if (k === 'escape' && inside) {
      leaveBuilding()
    }
  })
  addEventListener('keyup', (e) => {
    if (e.key.toLowerCase() === 'e' || e.key.toLowerCase() === 'enter') eHeld = false
  })
  render()
}

/* ---------------- 화면 ---------------- */

const render = () => {
  if (state.screen === 'workspace') {
    void ensureGame()
    stage.classList.add('on')

    // 작업을 새로 완료했으면 완료 동작을 한 번 재생한다
    const done = allTasks().filter((t) => t.done).length
    if (done > doneCount) room?.celebrate()
    doneCount = done

    app.replaceChildren(
      renderWorkspace({
        mode: room ? 'room' : 'island',
        near,
        inside,
        facility,
        seated: !!room?.seated(),
        roomName: inside?.id === 'room' ? '내 방' : ROOMS[state.project.room],
        onEnter: act,
        onOpenPanel: act,
        onRecenter: () => game?.recenter(),
        onExit: leaveBuilding,
      }),
    )
    if (dlg?.open) fillDialog()
    return
  }

  stage.classList.remove('on')
  if (state.screen === 'landing') app.replaceChildren(renderLanding())
  else if (state.screen === 'survey') app.replaceChildren(renderSurvey())
  else app.replaceChildren(renderAssign())
}

subscribe(render)
render()
