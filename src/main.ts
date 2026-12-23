import './style.css'

import { loadActor } from './game/actor'
import { createGame, type Game } from './game/engine'
import { loadWorld } from './game/world'
import { ROOMS, createRoom, type Room } from './game/interior'
import type { Place } from './game/world'
import { renderLanding } from './ui/landing'
import { renderSurvey } from './ui/survey'
import { renderAssign } from './ui/assignView'
import { placePanel, renderWorkspace } from './ui/workspace'
import { allTasks, state, subscribe } from './state/store'
import { load } from './state/progress'

const stage = document.getElementById('stage')!
const app = document.getElementById('app')!
document.getElementById('tags')?.remove()

let game: Game | null = null
let room: Room | null = null
let near: Place | null = null
let inside: Place | null = null
let openId: string | null = null
let dlg: HTMLDialogElement | null = null
let doneCount = 0

/* ---------------- 건물 기능 패널 (모달) ---------------- */

const fillDialog = () => {
  if (!dlg || !openId) return
  const { title, body } = placePanel(openId)
  dlg.replaceChildren()

  const head = document.createElement('header')
  head.innerHTML = `<small>모각팀플 · ${ROOMS[state.project.room]}</small><h2>${title}</h2>`
  dlg.appendChild(head)

  const scroll = document.createElement('div')
  scroll.className = 'dlg-body'
  scroll.appendChild(body)
  dlg.appendChild(scroll)

  const close = document.createElement('button')
  close.className = 'wide close'
  close.textContent = '닫기'
  close.onclick = () => dlg?.close()
  dlg.appendChild(close)
}

const openPanel = () => {
  if (!inside || dlg) return
  openId = inside.id
  dlg = document.createElement('dialog')
  dlg.className = 'place-dlg'
  document.body.appendChild(dlg)
  fillDialog()
  dlg.addEventListener('close', () => {
    dlg?.remove()
    dlg = null
    openId = null
    if (room) room.setPaused(false)
    else {
      inside = null
      render()
    }
  })
  room?.setPaused(true)
  dlg.showModal()
}

/* ---------------- 섬 <-> 건물 안 ---------------- */

/**
 * 팀 작업실만 '들어가는' 곳이다 — 프로젝트에서 고른 공간이 열린다.
 * 내 방과 표지판은 그 자리에서 패널만 띄운다.
 */
const enterBuilding = () => {
  const p = game?.current()
  if (!p || room) return
  inside = p
  if (p.id !== 'studio') {
    openPanel()
    render()
    return
  }
  game?.setHidden(true)
  room = createRoom(stage, state.project.room)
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
  render()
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

  addEventListener('keydown', (e) => {
    if (state.screen !== 'workspace') return
    const el = e.target as HTMLElement | null
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return
    const k = e.key.toLowerCase()
    if (k === 'e' || k === 'enter') {
      e.preventDefault()
      if (room) openPanel()
      else enterBuilding()
    } else if (k === 'escape' && inside && !dlg) {
      leaveBuilding()
    }
  })
  render()
}

/* ---------------- 화면 ---------------- */

const render = () => {
  if (state.screen === 'workspace') {
    void ensureGame()
    stage.classList.add('on')

    // 작업을 새로 완료했으면 건물 안에서 완료 동작을 한 번 재생한다
    const done = allTasks().filter((t) => t.done).length
    if (done > doneCount) room?.celebrate()
    doneCount = done

    app.replaceChildren(
      renderWorkspace({
        mode: room ? 'room' : 'island',
        near,
        inside,
        roomName: ROOMS[state.project.room],
        onEnter: enterBuilding,
        onOpenPanel: openPanel,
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
