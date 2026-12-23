import { esc, h, initials, pct, timeText } from './dom'
import { ROLES, roleMeta } from '../state/roles'
import { suggestRebalance } from '../ai/assign'
import {
  HAIR_COLORS,
  HAT_COLORS,
  SHIRT_COLORS,
  UNLOCKS,
  claimTrophy,
  levelInfo,
  myLook,
  nextUnlock,
  trophies,
  trophyEligible,
  unlocked,
} from '../state/progress'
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
  state,
  subProgress,
  toggleTask,
} from '../state/store'

export interface PlaceCtx {
  mapId: string
  mapName: string
  hint: string | null
}

/**
 * 장소에 따라 다른 UI를 띄운다.
 *
 *   마을    최소 HUD + 안내 문구만 (돌아다니며 노는 공간)
 *   회의소  토론
 *   작업실  작업 트리 · 팀 현황
 *   기록관  트로피
 *   내 방   캐릭터 꾸미기 · 해금 목록
 */
export const renderWorkspace = (place: PlaceCtx): HTMLElement => {
  const root = h('div')
  const d = daysLeft()
  const prog = overallProgress()
  const lv = levelInfo(me().id)
  const p = state.project

  /* ----- 상단 HUD ----- */
  const top = h('header', { class: 'card hud-top' })
  top.innerHTML = `
    <span class="place">${esc(place.mapName)}</span>
    <span class="name">${esc(p.name)}</span>
    <span class="spacer"></span>
    <span class="pill lvl" title="작업을 완료하면 경험치가 쌓여요">
      Lv.<b>${lv.level}</b>
      <span class="bar" style="width:52px"><i style="width:${pct(lv.ratio)}"></i></span>
      <span class="mono">${lv.into}/${lv.need}</span>
    </span>
    <span class="pill" title="전체 진척도">
      <span class="bar" style="width:52px"><i style="width:${pct(prog)}"></i></span>
      <b class="mono">${pct(prog)}</b>
    </span>
    <span class="dday ${d <= 3 ? 'urgent' : ''}">D-${d < 0 ? `+${-d}` : d}</span>
  `
  root.appendChild(top)

  /* ----- 장소별 패널 ----- */
  const panel = panelFor(place.mapId)
  if (panel) root.appendChild(panel)

  /* ----- AI 재분배 제안 (작업실에서만) ----- */
  if (place.mapId === 'studio') {
    const remaining = allTasks()
      .filter((t) => !t.done)
      .map((t) => ({ taskId: t.id, title: t.title, ownerId: t.ownerId, hours: t.hours }))
    const nudge = suggestRebalance(state.members, remaining)
    if (nudge) {
      const box = h('div', { class: 'card nudge' })
      box.innerHTML = `
        <h5>⚖️ AI 재분배 제안</h5>
        <div>${esc(nudge.reason)}</div>
        <div style="margin-top:6px">«${esc(nudge.taskTitle)}» → <b>${esc(memberById(nudge.toId)?.name ?? '')}</b></div>
        <div class="actions">
          <button class="btn sm primary" id="apply">적용</button>
          <button class="btn sm ghost" id="skip">나중에</button>
        </div>`
      box.querySelector<HTMLButtonElement>('#apply')!.onclick = () => {
        const t = allTasks().find((x) => x.id === nudge.taskId)
        if (t) t.ownerId = nudge.toId
        emit()
      }
      box.querySelector<HTMLButtonElement>('#skip')!.onclick = () => box.remove()
      root.appendChild(box)
    }
  }

  /* ----- 안내 문구 ----- */
  const hint = h('div', { class: `hint ${place.hint ? '' : 'off'}` })
  hint.textContent = place.hint ?? ''
  root.appendChild(hint)

  if (place.mapId === 'village' && !place.hint) {
    const tip = h('div', { class: 'hint tip' }, '방향키 · WASD 로 이동 — 건물 문으로 들어가면 작업이 시작돼요')
    root.appendChild(tip)
  }

  /* ----- 모바일 조이스틱 ----- */
  const stick = h('div', { class: 'joystick' }, '<div class="knob"></div>')
  stick.id = 'joystick'
  root.appendChild(stick)

  return root
}

/* ---------------- 장소별 패널 ---------------- */

const shell = (title: string, body: HTMLElement, foot?: HTMLElement): HTMLElement => {
  const side = h('aside', { class: 'card sidebar' })
  const head = h('div', { class: 'panel-head' })
  head.innerHTML = `<b>${esc(title)}</b>`
  side.appendChild(head)
  const wrap = h('div', { class: 'panel-body' })
  wrap.appendChild(body)
  side.appendChild(wrap)
  if (foot) side.appendChild(foot)
  return side
}

const panelFor = (mapId: string): HTMLElement | null => {
  if (mapId === 'studio') {
    const box = h('div')
    const tabs = h('nav', { class: 'tabs' })
    const tab = state.panel === 'team' ? 'team' : 'tasks'
    tabs.innerHTML = `
      <button data-tab="tasks" aria-selected="${tab === 'tasks'}">작업</button>
      <button data-tab="team" aria-selected="${tab === 'team'}">팀</button>`
    tabs.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.onclick = () => {
        state.panel = b.dataset.tab as typeof state.panel
        emit()
      }
    })
    box.appendChild(tabs)
    box.appendChild(tab === 'tasks' ? taskPanel() : teamPanel())
    return shell('작업실', box)
  }

  if (mapId === 'hall') {
    const foot = h('div', { class: 'chat-input' })
    foot.innerHTML = `<input id="saybox" placeholder="팀에게 한 마디…" /><button class="btn sm primary">보내기</button>`
    const input = foot.querySelector<HTMLInputElement>('input')!
    const send = () => {
      if (input.value.trim()) say(input.value)
    }
    foot.querySelector('button')!.addEventListener('click', send)
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') send()
    })
    return shell('회의소 · 토론', chatLog(), foot)
  }

  if (mapId === 'gallery') return shell('기록관', galleryPanel())
  if (mapId === 'room') return shell('내 방', roomPanel())
  return null // 마을에서는 패널 없음
}

/* ---------------- 작업 트리 ---------------- */

const taskPanel = (): HTMLElement => {
  const wrap = h('div', { class: 'panel-body' })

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
        <div class="bar" style="margin-bottom:8px"><i style="width:${pct(sp)}"></i></div>`

      for (const t of sub.tasks) {
        const owner = t.ownerId ? memberById(t.ownerId) : undefined
        const row = h('label', { class: `task ${t.done ? 'done' : ''}` })
        row.innerHTML = `
          <input type="checkbox" ${t.done ? 'checked' : ''} />
          <span>${esc(t.title)}</span>
          <span class="owner">${owner ? esc(owner.name) : '공동'} · ${t.hours}h</span>
          <button class="x" title="삭제">✕</button>`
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
      <select>${ROLES.map((r) => `<option value="${r.key}">${r.label}</option>`).join('')}</select>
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

  const addTop = h('div', { class: 'add-row' })
  addTop.innerHTML = `<input placeholder="대주제 추가…" /><button class="btn sm">+</button>`
  const ti = addTop.querySelector<HTMLInputElement>('input')!
  addTop.querySelector('button')!.onclick = () => {
    addTopic(ti.value)
    ti.value = ''
  }
  wrap.appendChild(addTop)
  return wrap
}

/* ---------------- 팀 ---------------- */

const teamPanel = (): HTMLElement => {
  const wrap = h('div', { class: 'panel-body' })

  for (const m of state.members) {
    const meta = m.role ? roleMeta(m.role) : undefined
    const mp = memberProgress(m.id)
    const ratio = mp.total ? mp.done / mp.total : 0
    const info = levelInfo(m.id)
    const el = h('div', { class: 'member' })
    el.innerHTML = `
      <div class="face" style="background:${m.avatarColor}">${esc(initials(m.name))}</div>
      <div>
        <div class="top">
          <b>${esc(m.name)}${m.isMe ? ' (나)' : ''}</b>
          <span class="pill mono" style="font-size:11px">Lv.${info.level}</span>
          ${meta ? `<span class="pill" style="border-color:${meta.color};color:${meta.color}">${meta.emoji} ${meta.label}</span>` : ''}
        </div>
        <div class="muted" style="font-size:12px;margin:4px 0">${esc(m.status)}</div>
        <div class="bar"><i style="width:${pct(ratio)}"></i></div>
        <div class="muted mono" style="font-size:11px;margin-top:4px">
          작업 ${mp.done}/${mp.total} · 기여도 ${contribution(m.id)}pt${m.bonus > 0 ? ` (가산 +${Math.round(m.bonus * 100)}%)` : ''}
        </div>
      </div>`
    wrap.appendChild(el)
  }

  const files = h('div', { style: 'margin-top:16px' })
  files.innerHTML = `
    <h4 class="sec">자료실</h4>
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
    <button class="btn sm" style="margin-top:8px;width:100%">＋ 결과물 올리기</button>`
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
      <span class="time">${timeText(msg.at)}</span>`
    wrap.appendChild(el)
  }
  return wrap
}

/* ---------------- 기록관 ---------------- */

const galleryPanel = (): HTMLElement => {
  const wrap = h('div')
  const elig = trophyEligible()

  wrap.innerHTML = `
    <p class="muted" style="font-size:13px;line-height:1.6;margin:0 0 12px">
      일정 인원 이상이 참여한 프로젝트를 끝내면 트로피가 여기에 남습니다.
    </p>
    <div class="trophies">
      ${trophies
        .map(
          (t) => `
        <div class="trophy">
          <div class="cup">🏆</div>
          <div>
            <b>${esc(t.title)}</b>
            <div class="muted mono" style="font-size:11px">${t.members}명 · ${new Date(t.at).toLocaleDateString('ko-KR')}</div>
          </div>
        </div>`,
        )
        .join('')}
    </div>
    <div class="card" style="padding:12px;margin-top:14px;font-size:13px;line-height:1.6">
      <b style="color:${elig.ok ? 'var(--mint)' : 'var(--amber)'}">${elig.ok ? '수여 가능' : '아직'}</b><br />
      <span class="muted">${esc(elig.reason)}</span>
    </div>`

  if (elig.ok) {
    const btn = h('button', { class: 'btn primary', style: 'width:100%;margin-top:10px' }, '트로피 받기')
    btn.onclick = () => {
      if (claimTrophy()) emit()
    }
    wrap.appendChild(btn)
  }
  return wrap
}

/* ---------------- 내 방 (꾸미기 · 해금) ---------------- */

const swatches = (
  label: string,
  colors: string[],
  current: string,
  locked: boolean,
  onPick: (c: string) => void,
): HTMLElement => {
  const row = h('div', { class: `swatch-row ${locked ? 'locked' : ''}` })
  row.innerHTML = `<span class="sw-label">${esc(label)}${locked ? ' 🔒' : ''}</span>`
  const bar = h('div', { class: 'chips' })
  for (const c of colors) {
    const b = h('button', {
      class: 'sw',
      style: `background:${c}`,
      'aria-pressed': String(c === current),
    })
    if (!locked) b.onclick = () => onPick(c)
    bar.appendChild(b)
  }
  row.appendChild(bar)
  return row
}

const roomPanel = (): HTMLElement => {
  const wrap = h('div')
  const lv = levelInfo(me().id)
  const next = nextUnlock()

  const head = h('div')
  head.innerHTML = `
    <div class="lvbig">
      <b>Lv.${lv.level}</b>
      <div class="bar" style="margin:6px 0 4px"><i style="width:${pct(lv.ratio)}"></i></div>
      <span class="muted mono" style="font-size:11px">${lv.into} / ${lv.need} XP</span>
    </div>
    ${next ? `<p class="muted" style="font-size:12px;margin:8px 0 14px">다음 해금 — Lv.${next.level} <b>${esc(next.label)}</b></p>` : ''}`
  wrap.appendChild(head)

  wrap.appendChild(
    swatches('머리 색', HAIR_COLORS, myLook.hair, !unlocked('hair'), (c) => {
      myLook.hair = c
      emit()
    }),
  )
  wrap.appendChild(
    swatches('옷 색', SHIRT_COLORS, myLook.shirt, !unlocked('shirt'), (c) => {
      myLook.shirt = c
      emit()
    }),
  )
  wrap.appendChild(
    swatches('모자', HAT_COLORS, myLook.hat ?? '', !unlocked('hat'), (c) => {
      myLook.hat = myLook.hat === c ? undefined : c
      emit()
    }),
  )

  const list = h('div', { style: 'margin-top:16px' })
  list.innerHTML = `
    <h4 class="sec">해금 목록</h4>
    <ul class="unlocks">
      ${UNLOCKS.map(
        (u) =>
          `<li class="${lv.level >= u.level ? 'on' : ''}">
             <span class="mono">Lv.${u.level}</span>
             <span>${esc(u.label)}</span>
             <span class="st">${lv.level >= u.level ? '해금' : '🔒'}</span>
           </li>`,
      ).join('')}
    </ul>`
  wrap.appendChild(list)
  return wrap
}
