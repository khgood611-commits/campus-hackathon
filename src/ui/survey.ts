import { esc, h } from './dom'
import { ROLES } from '../state/roles'
import { go, me, state } from '../state/store'
import type { RoleKey } from '../state/types'

/**
 * 개인 역량 분석 — 직접 장단점 적기 + 역할별 자신감/선호도 테스트.
 * "스스로를 객관적으로 평가하기 어렵다"는 문제 때문에 서술형만 받지 않고
 * 역할별 수치를 같이 받아 교차 검증한다.
 */
export const renderSurvey = (): HTMLElement => {
  const root = h('div', { class: 'overlay' })
  const m = me()

  const sliders = ROLES.map(
    (r) => `
      <div class="slider-row">
        <label for="sk-${r.key}">${r.emoji} ${r.label}</label>
        <input id="sk-${r.key}" type="range" min="0" max="5" step="1" value="${m.skill[r.key]}" data-kind="skill" data-role="${r.key}" />
        <b class="mono" data-out="skill-${r.key}">${m.skill[r.key]}</b>
      </div>`,
  ).join('')

  const tastes = ROLES.map(
    (r) => `
      <div class="slider-row">
        <label for="ts-${r.key}">${r.emoji} ${r.label}</label>
        <input id="ts-${r.key}" type="range" min="0" max="5" step="1" value="${m.taste[r.key]}" data-kind="taste" data-role="${r.key}" />
        <b class="mono" data-out="taste-${r.key}">${m.taste[r.key]}</b>
      </div>`,
  ).join('')

  const avoidChips = ROLES.map(
    (r) =>
      `<button class="chip" data-avoid="${r.key}" aria-pressed="${m.avoid.includes(r.key)}">${r.emoji} ${r.label}</button>`,
  ).join('')

  root.innerHTML = `
    <section class="card sheet">
      <h2>내 역량 분석</h2>
      <p class="lede">이 답변으로 역할을 추천해요. 솔직할수록 배정이 정확해집니다.</p>

      <label class="field"><span>잘하는 것 / 해본 프로젝트</span>
        <textarea id="strengths" rows="2">${esc(m.strengths)}</textarea></label>
      <label class="field"><span>자신 없는 것</span>
        <textarea id="weaknesses" rows="2">${esc(m.weaknesses)}</textarea></label>

      <h3 style="font-size:15px;margin:22px 0 2px">역할별 자신감 <span class="muted" style="font-weight:400">(0 = 전혀, 5 = 아주 잘함)</span></h3>
      ${sliders}

      <h3 style="font-size:15px;margin:22px 0 2px">하고 싶은 정도 <span class="muted" style="font-weight:400">(선호도)</span></h3>
      ${tastes}

      <h3 style="font-size:15px;margin:22px 0 8px">이건 정말 피하고 싶어요</h3>
      <div class="chips">${avoidChips}</div>

      <label class="field" style="margin-top:22px"><span>주당 참여 가능 시간</span>
        <input id="hours" type="number" min="1" max="60" value="${m.hours}" /></label>

      <div class="row" style="margin-top:6px">
        <button class="btn ghost" id="back" style="flex:0 0 auto">← 뒤로</button>
        <div style="flex:1"></div>
        <button class="btn primary" id="next" style="flex:0 0 auto">AI 역할 배정 받기 →</button>
      </div>
    </section>
  `

  root.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((input) => {
    input.oninput = () => {
      const role = input.dataset.role as RoleKey
      const kind = input.dataset.kind as 'skill' | 'taste'
      const v = Number(input.value)
      m[kind][role] = v
      root.querySelector(`[data-out="${kind}-${role}"]`)!.textContent = String(v)
    }
  })

  root.querySelectorAll<HTMLButtonElement>('[data-avoid]').forEach((btn) => {
    btn.onclick = () => {
      const role = btn.dataset.avoid as RoleKey
      const on = btn.getAttribute('aria-pressed') === 'true'
      btn.setAttribute('aria-pressed', String(!on))
      if (on) m.avoid = m.avoid.filter((r) => r !== role)
      else m.avoid.push(role)
    }
  })

  root.querySelector<HTMLButtonElement>('#back')!.onclick = () => go('landing')
  root.querySelector<HTMLButtonElement>('#next')!.onclick = () => {
    m.strengths = root.querySelector<HTMLTextAreaElement>('#strengths')!.value
    m.weaknesses = root.querySelector<HTMLTextAreaElement>('#weaknesses')!.value
    m.hours = Number(root.querySelector<HTMLInputElement>('#hours')!.value) || 10
    state.screen = 'assign'
    go('assign')
  }

  return root
}
