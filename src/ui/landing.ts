import { esc, h } from './dom'
import { ROOMS } from '../game/interior'
import { go, state } from '../state/store'

/**
 * 랜딩 — 프로젝트 만들기 / 초대 코드로 입장.
 * 카톡에서 나온 "딱딱한 형식 + 게임처럼" 두 갈래를 모드 선택으로 보여준다.
 */
export const renderLanding = (): HTMLElement => {
  const root = h('div', { class: 'overlay' })
  const p = state.project

  root.innerHTML = `
    <section class="card sheet">
      <h1>모각팀플</h1>
      <p class="tagline">모여서 각자, 그런데 역할은 공정하게</p>
      <p class="lede">
        강점·약점만 적으라고 하면 스스로를 객관적으로 보기 어렵죠. 그래서 짧은 역량 테스트로 뽑아냅니다.<br />
        PPT·발표처럼 <b>모두가 기피하는 일</b>은 잘게 쪼개 나눠 맡기고, 떠안은 사람에게는 기여도 가산점을 줍니다.<br />
        배정이 끝나면 3D 작업실에 모여 서로의 진척도를 캐릭터 상태창으로 봅니다.
      </p>

      <div class="mode-grid">
        <button class="mode" data-mode="ai" aria-pressed="true">
          <b>🤖 AI 역할 추천</b>
          <small>역량 테스트 → 역할 자동 배정 → 근거 확인 후 합의. 규모 있는 팀플용.</small>
        </button>
        <button class="mode" data-mode="game" aria-pressed="false">
          <b>🎲 게임처럼 뽑기</b>
          <small>기피 업무에 가산점을 걸고 돌려 뽑는 방식. 가벼운 조별과제용. (다음 스프린트)</small>
        </button>
      </div>

      <div class="row">
        <label class="field"><span>프로젝트 이름</span><input id="pname" value="${esc(p.name)}" /></label>
        <label class="field"><span>마감일</span><input id="pdue" type="date" value="${p.dueAt.slice(0, 10)}" /></label>
      </div>
      <label class="field"><span>목표 / 요구사항</span><input id="pgoal" value="${esc(p.goal)}" /></label>
      <label class="field"><span>내 닉네임</span><input id="pnick" value="나" maxlength="8" /></label>

      <div class="field">
        <span>팀 공간 — 건물에 들어가면 이 공간이 나와요</span>
        <div class="space-grid" id="spaces">
          ${ROOMS.map(
            (name, i) => `
            <button type="button" class="space" data-room="${i}" aria-pressed="${state.project.room === i}">
              <img src="/rooms/thumb/${i}.webp" alt="" loading="lazy" />
              <span>${esc(name)}</span>
            </button>`,
          ).join('')}
        </div>
      </div>

      <div class="row" style="align-items:center">
        <div class="pill" style="flex:0 0 auto">초대 코드 <b class="mono">${p.inviteCode}</b></div>
        <div style="flex:1"></div>
        <button class="btn primary" id="start" style="flex:0 0 auto">역량 테스트 시작 →</button>
      </div>
      <p class="muted" style="font-size:12px;margin:14px 0 0">
        데모 버전이라 팀원 3명과 작업 목록은 예시 데이터로 채워져 있어요.
      </p>
    </section>
  `

  root.querySelectorAll<HTMLButtonElement>('.space').forEach((btn) => {
    btn.onclick = () => {
      root.querySelectorAll('.space').forEach((b) => b.setAttribute('aria-pressed', 'false'))
      btn.setAttribute('aria-pressed', 'true')
      state.project.room = Number(btn.dataset.room)
    }
  })

  root.querySelectorAll<HTMLButtonElement>('.mode').forEach((btn) => {
    btn.onclick = () => {
      root.querySelectorAll('.mode').forEach((b) => b.setAttribute('aria-pressed', 'false'))
      btn.setAttribute('aria-pressed', 'true')
      if (btn.dataset.mode === 'game') alert('게임 모드는 아직 기획 단계예요. 지금은 AI 추천으로 둘러보세요!')
    }
  })

  root.querySelector<HTMLButtonElement>('#start')!.onclick = () => {
    const name = root.querySelector<HTMLInputElement>('#pname')!.value.trim()
    const goal = root.querySelector<HTMLInputElement>('#pgoal')!.value.trim()
    const due = root.querySelector<HTMLInputElement>('#pdue')!.value
    const nick = root.querySelector<HTMLInputElement>('#pnick')!.value.trim()
    if (name) state.project.name = name
    if (goal) state.project.goal = goal
    if (due) state.project.dueAt = new Date(`${due}T23:59:00`).toISOString()
    const me = state.members.find((m) => m.isMe)
    if (me && nick) me.name = nick
    go('survey')
  }

  return root
}
