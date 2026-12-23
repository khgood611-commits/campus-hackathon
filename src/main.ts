import './style.css'

import { createGame, type Game } from './game/engine'
import type { Place } from './game/world'
import { renderLanding } from './ui/landing'
import { renderSurvey } from './ui/survey'
import { renderAssign } from './ui/assignView'
import { placePanel, renderWorkspace } from './ui/workspace'
import { state, subscribe } from './state/store'
import { load } from './state/progress'

const stage = document.getElementById('stage')!
const app = document.getElementById('app')!
document.getElementById('tags')?.remove()

let game: Game | null = null
let near: Place | null = null
let openId: string | null = null
let dlg: HTMLDialogElement | null = null

/* ---------------- 건물 패널 (모달) ---------------- */

const fillDialog = () => {
  if (!dlg || !openId) return
  const { title, body } = placePanel(openId)
  dlg.replaceChildren()

  const head = document.createElement('header')
  head.innerHTML = `<small>TEAMFIT · 봄섬</small><h2>${title}</h2>`
  dlg.appendChild(head)

  const scroll = document.createElement('div')
  scroll.className = 'dlg-body'
  scroll.appendChild(body)
  dlg.appendChild(scroll)

  const close = document.createElement('button')
  close.className = 'wide close'
  close.textContent = '섬으로 돌아가기'
  close.onclick = () => dlg?.close()
  dlg.appendChild(close)
}

const openPlace = () => {
  const p = game?.current()
  if (!p || dlg) return
  openId = p.id
  dlg = document.createElement('dialog')
  dlg.className = 'place-dlg'
  document.body.appendChild(dlg)
  fillDialog()
  dlg.addEventListener('close', () => {
    dlg?.remove()
    dlg = null
    openId = null
    game?.setPaused(false)
  })
  game?.setPaused(true)
  dlg.showModal()
}

/* ---------------- 게임 ---------------- */

const ensureGame = () => {
  if (game) return
  load()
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
      openPlace()
    }
  })
}

/* ---------------- 화면 ---------------- */

const render = () => {
  if (state.screen === 'workspace') {
    ensureGame()
    stage.classList.add('on')
    app.replaceChildren(
      renderWorkspace({
        near,
        onOpen: openPlace,
        onRecenter: () => game?.recenter(),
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
