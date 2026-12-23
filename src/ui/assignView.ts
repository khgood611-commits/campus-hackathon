import { esc, h, initials } from './dom'
import { roleMeta } from '../state/roles'
import { applyAssignment, runAssignment, type Suggestion } from '../ai/assign'
import { go, reassignOwners, state, swapRoles } from '../state/store'

/**
 * AI 역할 배정 결과 + 근거 + 합의/교환.
 * 여기가 서비스의 핵심 차별점이라 "왜 이렇게 나눴는지"를 가장 크게 보여준다.
 */
export const renderAssign = (): HTMLElement => {
  const root = h('div', { class: 'overlay' })

  const draw = () => {
    const suggestions: Suggestion[] = runAssignment(state.members)
    applyAssignment(state.members, suggestions)
    reassignOwners()

    const cards = suggestions
      .map((s) => {
        const m = state.members.find((x) => x.id === s.memberId)!
        const meta = roleMeta(s.role)
        const bonusPill = s.bonus > 0
          ? `<span class="pill" style="border-color:${'#ffb86b'};color:#ffb86b">기여도 +${Math.round(s.bonus * 100)}%</span>`
          : ''
        const sharedText = s.shared.length
          ? `<div class="pill" style="margin-top:8px">공동 분담 · ${s.shared.map((r) => roleMeta(r).label).join(' / ')}</div>`
          : ''
        return `
          <article class="assign">
            <div class="face" style="background:${m.avatarColor}">${esc(initials(m.name))}</div>
            <div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                <b>${esc(m.name)}</b>
                <span class="pill" style="border-color:${meta.color};color:${meta.color}">${meta.emoji} ${meta.label}</span>
                ${bonusPill}
              </div>
              <ul class="why">${s.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
              ${sharedText}
            </div>
            <div style="text-align:right">
              <div class="mono muted" style="font-size:11px">적합도</div>
              <div class="mono" style="font-size:18px;color:${meta.color}">${s.score.toFixed(2)}</div>
            </div>
          </article>`
      })
      .join('')

    const options = state.members
      .map((m) => `<option value="${m.id}">${esc(m.name)} · ${roleMeta(m.role!).label}</option>`)
      .join('')

    root.innerHTML = `
      <section class="card sheet">
        <h2>AI 역할 배정 결과</h2>
        <p class="lede">
          역량 45% · 선호도 35% · 가용 시간 20%로 계산하고, 기피한 역할에는 감점을 줬어요.
          아무도 원하지 않는 일은 전원이 나눠 맡고 기여도 가산점으로 보상합니다.
        </p>
        <div class="assign-list">${cards}</div>

        <h3 style="font-size:15px;margin:0 0 8px">마음에 안 들면 바꾸기</h3>
        <div class="row" style="align-items:flex-end">
          <label class="field" style="margin:0"><span>이 사람과</span><select id="swapA">${options}</select></label>
          <label class="field" style="margin:0"><span>이 사람의 역할을 교환</span><select id="swapB">${options}</select></label>
          <button class="btn sm" id="doSwap" style="flex:0 0 auto">교환</button>
        </div>

        <div class="row" style="margin-top:22px">
          <button class="btn ghost" id="back" style="flex:0 0 auto">← 설문 다시</button>
          <button class="btn" id="redo" style="flex:0 0 auto">🔄 다시 배정</button>
          <div style="flex:1"></div>
          <button class="btn primary" id="enter" style="flex:0 0 auto">동의하고 작업실 입장 →</button>
        </div>
      </section>
    `

    root.querySelector<HTMLButtonElement>('#back')!.onclick = () => go('survey')
    root.querySelector<HTMLButtonElement>('#redo')!.onclick = draw
    root.querySelector<HTMLButtonElement>('#enter')!.onclick = () => go('workspace')
    root.querySelector<HTMLButtonElement>('#doSwap')!.onclick = () => {
      const a = root.querySelector<HTMLSelectElement>('#swapA')!.value
      const b = root.querySelector<HTMLSelectElement>('#swapB')!.value
      if (a === b) return
      swapRoles(a, b)
      // 교환 후에는 재배정하지 않고 현재 역할 그대로 다시 그린다
      renderAfterSwap()
    }
  }

  /** 교환 결과는 AI 재계산 없이 그대로 유지해야 해서 따로 그린다 */
  const renderAfterSwap = () => {
    const cards = state.members
      .map((m) => {
        const meta = roleMeta(m.role!)
        return `
          <article class="assign">
            <div class="face" style="background:${m.avatarColor}">${esc(initials(m.name))}</div>
            <div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                <b>${esc(m.name)}</b>
                <span class="pill" style="border-color:${meta.color};color:${meta.color}">${meta.emoji} ${meta.label}</span>
              </div>
              <ul class="why"><li>팀 합의로 직접 교환한 역할이에요</li></ul>
            </div>
            <div></div>
          </article>`
      })
      .join('')
    root.querySelector('.assign-list')!.innerHTML = cards
  }

  draw()
  return root
}
