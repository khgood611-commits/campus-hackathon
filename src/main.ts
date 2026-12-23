import './style.css'

import { createGame, type Game } from './game/engine'
import { renderLanding } from './ui/landing'
import { renderSurvey } from './ui/survey'
import { renderAssign } from './ui/assignView'
import { renderWorkspace, type PlaceCtx } from './ui/workspace'
import { state, subscribe } from './state/store'

const stage = document.getElementById('stage')!
const app = document.getElementById('app')!
document.getElementById('tags')?.remove()

let game: Game | null = null
let hintEl: HTMLElement | null = null

const place: PlaceCtx = { mapId: 'village', mapName: '길드 마을', hint: null }

/** 게임은 한 번만 만들고 화면 전환과 무관하게 계속 돈다 */
const ensureGame = () => {
  if (game) return
  game = createGame(stage)

  game.onEnter((id, name) => {
    place.mapId = id
    place.mapName = name
    place.hint = null
    render() // 장소가 바뀌면 패널 구성이 통째로 달라진다
  })

  // 안내 문구는 자주 바뀌므로 전체를 다시 그리지 않고 글자만 갈아끼운다
  game.onHint((text) => {
    place.hint = text
    if (!hintEl) return
    hintEl.textContent = text ?? ''
    hintEl.classList.toggle('off', !text)
  })
}

const render = () => {
  app.innerHTML = ''
  hintEl = null

  if (state.screen === 'workspace') {
    ensureGame()
    stage.classList.add('on')
    const ui = renderWorkspace(place)
    app.appendChild(ui)
    hintEl = ui.querySelector<HTMLElement>('.hint:not(.tip)')
    const stick = ui.querySelector<HTMLElement>('#joystick')
    if (stick && game) game.attachStick(stick)
    return
  }

  stage.classList.remove('on')
  if (state.screen === 'landing') app.appendChild(renderLanding())
  else if (state.screen === 'survey') app.appendChild(renderSurvey())
  else app.appendChild(renderAssign())
}

subscribe(render)
render()
