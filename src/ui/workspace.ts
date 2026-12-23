import { esc, h, initials, pct, timeText } from './dom'
import { ROLES, roleMeta } from '../state/roles'
import { suggestRebalance } from '../ai/assign'
import {
  addSubTopic,
  addTask,
  addTopic,
  allTasks,
  contribution,
  daysLeft,
  emit,
  me,
  memberById,
  memberProgress,
  overallProgress,
  removeTask,
  say,
  setPanel,
  state,
  subProgress,
  toggleTask,
} from '../state/store'

/** 작업실 HUD + 사이드바 전체. 상태가 바뀔 때마다 통째로 다시 그린다. */
export const renderWorkspace = (): HTMLElement => {
  const root = h('div')
  const d = daysLeft()
  const prog = overallProgress()
  const p = state.project

  const top = h('header', { class: 'card hud-top' })
  top.innerHTML = `
    <span class="name">${esc(p.name)}</span>
    <span class="pill">초대코드 <b class="mono">${p.inviteCode}</b></span>
    <span class="spacer"></span>
    <span class="pill" style="min-width:150px">
      <span style="flex:0 0 auto">진척도</span>
      <span class="bar" style="flex:1"><i style="width:${pct(prog)}"></i></span>
      <b class="mono">${pct(prog)}</b>
    </span>
    <span class="dday ${d <= 3 ? 'urgent' : ''}">D-${d < 0 ? `+${-d}` : d}</span>
  `
  root.appendChild(top)

  const side = h('aside', { class: `card sidebar ${state.panel ? '' : 'closed'}` })
  const tab = state.panel ?? 'tasks'
  const tabs = h('nav', { class: 'tabs' })
  tabs.innerHTML = (
    [
      ['tasks', '작업'],
      ['team', '팀'],
      ['chat', '토론'],
    ] as const
  )
    .map(([k, label]) => `<button data-tab="${k}" aria-selected="${tab === k}">${label}</button>`)
    .join('')
  tabs.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.onclick = () => {
      state.panel = b.dataset.tab as typeof state.panel
      emit()
    }
  })
  side.appendChild(tabs)

  const body = h('div', { class: 'panel-body' })
  if (tab === 'tasks') body.appendChild(taskPanel())
  else if (tab === 'team') body.appendChild(teamPanel())
  else body.appendChild(chatLog())
  side.appendChild(body)

  if (tab === 'chat') {
    const inputRow = h('div', { class: 'chat-input' })
    inputRow.innerHTML = `<input id="saybox" placeholder="팀에게 한 마디…" /><button class="btn sm primary">보내기</button>`
    const input = inputRow.querySelector<HTMLInputElement>('input')!
    const send = () => {
      if (!input.value.trim()) return
      say(input.value)
    }
    inputRow.querySelector('button')!.addEventListener('click', send)
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') send()
    })
    side.appendChild(inputRow)
    queueMicrotask(() => input.focus())
  }
  root.appendChild(side)

  // 모바일에서 사이드바 접기/펼치기 (좁은 화면에선 패널이 3D 화면을 가려서 필요)
  const toggle = h('button', { class: 'btn sm panel-toggle' }, state.panel ? '▼ 접기' : '▲ 작업 패널')
  toggle.onclick = () => setPanel(tab)
  root.appendChild(toggle)

  // AI 동적 재분배 제안
  const remaining = allTasks()
    .filter((t) => !t.done)
    .map((t) => ({ taskId: t.id, title: t.title, ownerId: t.ownerId, hours: t.hours }))
  const nudge = suggestRebalance(state.members, remaining)
  if (nudge && state.screen === 'workspace') {
    const box = h('div', { class: 'card nudge' })
    box.innerHTML = `
      <h5>⚖️ AI 재분배 제안</h5>
      <div>${esc(nudge.reason)}</div>
      <div style="margin-top:6px">«${esc(nudge.taskTitle)}» → <b>${esc(memberById(nudge.toId)?.name ?? '')}</b></div>
      <div class="actions">
        <button class="btn sm primary" id="apply">적용</button>
        <button class="btn sm ghost" id="skip">나중에</button>
      </div>
    `
    box.querySelector<HTMLButtonElement>('#apply')!.onclick = () => {
      const t = allTasks().find((x) => x.id === nudge.taskId)
      if (t) t.ownerId = nudge.toId
      emit()
    }
    box.querySelector<HTMLButtonElement>('#skip')!.onclick = () => box.remove()
    root.appendChild(box)
  }

  const hint = h('div', { class: 'hint' }, 'WASD / 화살표로 이동 · 책상 앞에서 <b>E</b> 눌러 작업 상태 바꾸기')
  root.appendChild(hint)

  const stick = h('div', { class: 'joystick' }, '<div class="knob"></div>')
  stick.id = 'joystick'
  root.appendChild(stick)

  return root
}

/* ---------------- 작업 패널: 대주제 > 소주제 > 작업 ---------------- */

const taskPanel = (): HTMLElement => {
  const wrap = h('div')

  for (const topic of state.project.topics) {
    const box = h('section', { class: 'topic' })
    box.innerHTML = `<h4>${esc(topic.title)}</h4>`

    for (const sub of topic.subs) {
      const meta = roleMeta(sub.role)
      const sp = subProgress(sub.id)
      const el = h('div', { class: 'sub' })
      el.innerHTML = `
        <div class="sub-head">
          <span style="color:${meta.color}">${meta.emoji}</span>
          <b>${esc(sub.title)}</b>
          <span class="pct">${pct(sp)}</span>
        </div>
        <div class="bar" style="margin-bottom:8px"><i style="width:${pct(sp)}"></i></div>
      `
      for (const t of sub.tasks) {
        const owner = t.ownerId ? memberById(t.ownerId) : undefined
        const row = h('label', { class: `task ${t.done ? 'done' : ''}` })
        row.innerHTML = `
          <input type="checkbox" ${t.done ? 'checked' : ''} />
          <span>${esc(t.title)}</span>
          <span class="owner">${owner ? esc(owner.name) : '공동'} · ${t.hours}h</span>
          <button class="x" title="삭제">✕</button>
        `
        row.querySelector<HTMLInputElement>('input')!.onchange = () => toggleTask(t.id)
        row.querySelector<HTMLButtonElement>('.x')!.onclick = (e) => {
          e.preventDefault()
          removeTask(t.id)
        }
        el.appendChild(row)
      }

      const add = h('div', { class: 'add-row' })
      add.innerHTML = `<input placeholder="작업 추가…" /><button class="btn sm">+</button>`
      const input = add.querySelector<HTMLInputElement>('input')!
      const commit = () => {
        addTask(sub.id, input.value)
        input.value = ''
      }
      add.querySelector('button')!.onclick = commit
      input.onkeydown = (e) => {
        if (e.key === 'Enter') commit()
      }
      el.appendChild(add)
      box.appendChild(el)
    }

    const addSub = h('div', { class: 'add-row' })
    addSub.innerHTML = `
      <input placeholder="소주제 추가…" />
      <select style="max-width:112px;border-radius:8px;background:rgba(0,0,0,.3);border:1px solid var(--line-strong);padding:6px">
        ${ROLES.map((r) => `<option value="${r.key}">${r.label}</option>`).join('')}
      </select>
      <button class="btn sm">+</button>`
    const subInput = addSub.querySelector<HTMLInputElement>('input')!
    const subRole = addSub.querySelector<HTMLSelectElement>('select')!
    addSub.querySelector('button')!.onclick = () => {
      addSubTopic(topic.id, subInput.value, subRole.value as never)
      subInput.value = ''
    }
    box.appendChild(addSub)
    wrap.appendChild(box)
  }

  const addTop = h('div', { class: 'add-row', style: 'margin-top:4px' })
  addTop.innerHTML = `<input placeholder="대주제 추가…" /><button class="btn sm">+</button>`
  const ti = addTop.querySelector<HTMLInputElement>('input')!
  addTop.querySelector('button')!.onclick = () => {
    addTopic(ti.value)
    ti.value = ''
  }
  wrap.appendChild(addTop)

  return wrap
}

/* ---------------- 팀 패널: 역할 · 진척도 · 기여도 ---------------- */

const teamPanel = (): HTMLElement => {
  const wrap = h('div')

  for (const m of state.members) {
    const meta = m.role ? roleMeta(m.role) : undefined
    const mp = memberProgress(m.id)
    const ratio = mp.total ? mp.done / mp.total : 0
    const el = h('div', { class: 'member' })
    el.innerHTML = `
      <div class="face" style="background:${m.avatarColor}">${esc(initials(m.name))}</div>
      <div>
        <div class="top">
          <b>${esc(m.name)}${m.isMe ? ' (나)' : ''}</b>
          ${meta ? `<span class="pill" style="border-color:${meta.color};color:${meta.color}">${meta.emoji} ${meta.label}</span>` : ''}
        </div>
        <div class="muted" style="font-size:12px;margin:4px 0">${esc(m.status)}</div>
        <div class="bar"><i style="width:${pct(ratio)}"></i></div>
        <div class="muted mono" style="font-size:11px;margin-top:4px">
          작업 ${mp.done}/${mp.total} · 기여도 ${contribution(m.id)}pt${m.bonus > 0 ? ` (가산 +${Math.round(m.bonus * 100)}%)` : ''} · 주 ${m.hours}h
        </div>
      </div>
    `
    wrap.appendChild(el)
  }

  const files = h('div', { style: 'margin-top:18px' })
  files.innerHTML = `
    <h4 style="font-size:13px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;margin:0 0 6px">자료실</h4>
    <ul class="files">
      ${state.files
        .map(
          (f) =>
            `<li>📎 <span style="flex:1">${esc(f.name)}</span><span class="muted mono" style="font-size:11px">${esc(
              memberById(f.byId)?.name ?? '',
            )} · ${f.size}</span></li>`,
        )
        .join('')}
    </ul>
    <button class="btn sm" style="margin-top:8px;width:100%">＋ 결과물 올리기</button>
  `
  files.querySelector('button')!.onclick = () => {
    state.files.push({
      id: `f${Date.now()}`,
      name: `산출물_${state.files.length + 1}.zip`,
      byId: me().id,
      size: '1.1MB',
      at: Date.now(),
    })
    emit()
  }
  wrap.appendChild(files)

  return wrap
}

/* ---------------- 토론 ---------------- */

const chatLog = (): HTMLElement => {
  const wrap = h('div', { class: 'chat-log' })
  for (const msg of state.chat) {
    const who = memberById(msg.authorId)
    const el = h('div', { class: 'msg' })
    el.innerHTML = `
      <span class="who" style="color:${who?.avatarColor ?? '#fff'}">${esc(who?.name ?? '?')}</span>
      <span>${esc(msg.text)}</span>
      <span class="time">${timeText(msg.at)}</span>
    `
    wrap.appendChild(el)
  }
  queueMicrotask(() => wrap.parentElement?.scrollTo(0, wrap.parentElement.scrollHeight))
  return wrap
}
