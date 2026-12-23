import { esc, h, initials, pct, timeText } from './dom'
import { ROLES, roleMeta } from '../state/roles'
import { suggestRebalance } from '../ai/assign'
import type { Place } from '../game/world'
import type { Interactable } from '../game/spaces'
import { ROOMS } from '../game/interior'
import {
  TINTS,
  UNLOCKS,
  claimTrophy,
  levelInfo,
  myLook,
  nextUnlock,
  save,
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

export interface HudCtx {
  /** 섬 밖인지 건물 안인지 */
  mode: 'island' | 'room'
  /** 섬에서 지금 문 앞에 서 있는 건물 */
  near: Place | null
  /** 건물 안이라면 어떤 건물인지 */
  inside: Place | null
  /** 공간 안에서 지금 가까이 있는 시설물 */
  facility: Interactable | null
  /** 앉아 있는지 */
  seated: boolean
  roomName: string
  onEnter: () => void
  onOpenPanel: () => void
  onRecenter: () => void
  onExit: () => void
}

/** 섬 위 / 건물 안 공통 HUD */
export const renderWorkspace = (ctx: HudCtx): HTMLElement => {
  const root = h('div')
  const lv = levelInfo(me().id)
  const d = daysLeft()
  const prog = overallProgress()
  const inRoom = ctx.mode === 'room'

  const head = h('header', { class: 'hud' })
  head.innerHTML = `
    <span class="brand">모각팀플</span>
    <span class="isle">${esc(inRoom ? ctx.roomName : '세 섬')}</span>
    <span class="stat" title="전체 진행률">
      <span class="bar"><i style="width:${pct(prog)}"></i></span><b>${pct(prog)}</b>
    </span>
    <span class="stat lv" title="세부 작업을 완료하면 경험치가 올라요">
      Lv.<b>${lv.level}</b><span class="bar sm"><i style="width:${pct(lv.ratio)}"></i></span>
    </span>
    <span class="dday ${d <= 3 ? 'urgent' : ''}">D-${d < 0 ? `+${-d}` : d}</span>`
  root.appendChild(head)

  const corner = h('button', { class: 'pin' }, inRoom ? '밖으로 나가기' : '시작점')
  corner.onclick = inRoom ? ctx.onExit : ctx.onRecenter
  root.appendChild(corner)

  const go = h('button', { class: 'go' })
  if (inRoom) {
    // 시설물 근처에서만 안내가 뜬다. 아무것도 없는 자리에서는 아무 일도 하지 않는다
    const label = ctx.seated ? '일어서기' : ctx.facility?.label
    go.hidden = !label
    go.textContent = label ? `E · ${label}` : ''
    go.onclick = ctx.onOpenPanel
  } else {
    go.hidden = !ctx.near
    const verb = ctx.near?.id === 'studio' ? '들어가기' : '열기'
    go.textContent = ctx.near ? `${ctx.near.name} ${verb} · E` : ''
    go.onclick = ctx.onEnter
  }
  root.appendChild(go)

  const hint = h('aside', { class: 'tip' })
  hint.textContent = inRoom
    ? ctx.seated
      ? '앉아 있는 중 — E 로 일어섭니다'
      : '방향키 / WASD 로 이동 · 바닥을 탭하면 그쪽으로 걸어가요 · 0 으로 디버그'
    : ctx.near
      ? ctx.near.desc
      : '땅을 탭하거나 드래그 · 방향키 / WASD — 건물 앞에서 E'
  root.appendChild(hint)

  return root
}

/* ---------------- 시설물 -> 기존 패널 연결 ---------------- */

/**
 * 공간 안 시설물이 여는 패널.
 * 새 페이지를 만들지 않고, 지금까지 쓰던 패널을 그대로 연결했다.
 */
export const facilityPanel = (action: string): { title: string; body: HTMLElement } => {
  switch (action) {
    case 'desk':
      return { title: '내 책상', body: myDeskPanel() }
    case 'board':
      return { title: '팀 칠판', body: teamBoardPanel() }
    case 'files':
      return { title: '자료실', body: filesPanel() }
    case 'meeting':
      return { title: '회의 테이블', body: hallPanel() }
    case 'present':
      return { title: '발표 준비', body: deckPanel() }
    case 'calendar':
      return { title: '개인 일정', body: calendarPanel() }
    case 'trophy':
      return { title: '트로피 진열장', body: galleryPanel() }
    case 'wardrobe':
      return { title: '옷장', body: roomPanel() }
    case 'memo':
      return { title: '메모판', body: guidePanel() }
    default:
      return { title: '안내', body: guidePanel() }
  }
}

/** 내 책상 — 나에게 배정된 세부 작업만 모아 본다 (store 단일 기준) */
const myDeskPanel = (): HTMLElement => {
  const wrap = h('div')
  const meId = me().id
  const meta = me().role ? roleMeta(me().role!) : undefined
  const mine = allTasks().filter((t) => t.ownerId === meId)
  const done = mine.filter((t) => t.done).length
  const hours = mine.reduce((a, t) => a + t.hours, 0)
  const doneHours = mine.filter((t) => t.done).reduce((a, t) => a + t.hours, 0)

  wrap.innerHTML = `
    <div class="row-line"><b>담당 역할</b><span>${meta ? `${meta.emoji} ${meta.label}` : '미배정'}</span></div>
    <div class="row-line"><b>내 작업</b><span>${done} / ${mine.length}건 · ${doneHours}/${hours}h</span></div>
    <div class="bar" style="width:100%;margin:10px 0 14px"><i style="width:${pct(hours ? doneHours / hours : 0)}"></i></div>`

  if (!mine.length) {
    const p = h('p', { class: 'lede' }, '아직 배정된 작업이 없어요. 팀 칠판에서 역할을 확인해 보세요.')
    wrap.appendChild(p)
    return wrap
  }

  for (const t of mine) {
    const row = h('label', { class: `task ${t.done ? 'done' : ''}` })
    row.innerHTML = `
      <input type="checkbox" ${t.done ? 'checked' : ''} />
      <span>${esc(t.title)}</span>
      <span class="owner">${t.hours}h</span>`
    row.querySelector<HTMLInputElement>('input')!.onchange = () => {
      toggleTask(t.id)
      save()
    }
    wrap.appendChild(row)
  }

  const note = h('p', { class: 'lede', style: 'margin-top:14px' },
    '여기서 체크하면 팀 칠판과 전체 진행률에 바로 반영됩니다.')
  wrap.appendChild(note)
  return wrap
}

/** 팀 칠판 — 전체 진행률과 팀원별 현황 */
const teamBoardPanel = (): HTMLElement => {
  const wrap = h('div')
  const tasks = allTasks()
  const byCount = tasks.length ? tasks.filter((t) => t.done).length / tasks.length : 0

  wrap.innerHTML = `
    <div class="lvbig">
      <b>${pct(overallProgress())}</b>
      <div class="bar"><i style="width:${pct(overallProgress())}"></i></div>
      <small>작업 시간 기준 · 건수 기준 ${pct(byCount)} (${tasks.filter((t) => t.done).length}/${tasks.length}건)</small>
    </div>`

  wrap.appendChild(teamList())

  const left = tasks.filter((t) => !t.done)
  const box = h('div', { class: 'fold-body' })
  box.innerHTML = `<h4 class="sec">남은 작업 ${left.length}건</h4>` +
    (left.length
      ? left
          .slice(0, 8)
          .map(
            (t) =>
              `<div class="row-line"><b>${esc(t.title)}</b><span>${
                t.ownerId ? esc(memberById(t.ownerId)?.name ?? '') : '공동'
              } · ${t.hours}h</span></div>`,
          )
          .join('')
      : '<p class="lede">모두 끝났어요.</p>')
  wrap.appendChild(box)
  return wrap
}

/** 개인 일정 — 마감일까지 남은 일수와 내 작업량 */
const calendarPanel = (): HTMLElement => {
  const wrap = h('div')
  const d = daysLeft()
  const mine = allTasks().filter((t) => t.ownerId === me().id && !t.done)
  const hours = mine.reduce((a, t) => a + t.hours, 0)
  const perDay = d > 0 ? (hours / d).toFixed(1) : '-'
  wrap.innerHTML = `
    <div class="lvbig"><b>D-${d < 0 ? `+${-d}` : d}</b>
      <small>${new Date(state.project.dueAt).toLocaleDateString('ko-KR')} 마감</small></div>
    <div class="row-line"><b>남은 내 작업</b><span>${mine.length}건 · ${hours}h</span></div>
    <div class="row-line"><b>하루 평균 필요</b><span>${perDay}h</span></div>
    <p class="lede" style="margin-top:14px">
      업무별 개별 마감일은 아직 없습니다. 지금은 프로젝트 마감일 하나를 기준으로 계산합니다.
    </p>`
  return wrap
}

/* ---------------- 건물별 패널 ---------------- */

export const placePanel = (id: string): { title: string; body: HTMLElement } => {
  if (id === 'studio') return { title: '팀 작업실', body: studioPanel() }
  if (id === 'guide') return { title: '안내 표지판', body: guidePanel() }
  return { title: '내 방', body: roomPanel() }
}

/** 작업실 안에서 탭으로 나눈다 — 건물을 여러 채 두는 대신 한곳에 모았다 */
const TABS = [
  ['tasks', '작업'],
  ['team', '팀'],
  ['chat', '회의'],
  ['deck', '발표'],
  ['files', '자료'],
] as const

type TabKey = (typeof TABS)[number][0]
let tab: TabKey = 'tasks'

const studioPanel = (): HTMLElement => {
  const wrap = h('div')

  const nav = h('nav', { class: 'tabs' })
  nav.innerHTML = TABS.map(
    ([k, label]) => `<button data-tab="${k}" aria-selected="${tab === k}">${label}</button>`,
  ).join('')
  nav.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.onclick = () => {
      tab = b.dataset.tab as TabKey
      emit()
    }
  })
  wrap.appendChild(nav)

  if (tab === 'tasks') wrap.appendChild(tasksTab())
  else if (tab === 'team') wrap.appendChild(teamList())
  else if (tab === 'chat') wrap.appendChild(hallPanel())
  else if (tab === 'deck') wrap.appendChild(deckPanel())
  else wrap.appendChild(filesPanel())

  return wrap
}

const guidePanel = (): HTMLElement => {
  const wrap = h('div')
  wrap.innerHTML = `
    <p class="lede">세 섬을 다리로 오갑니다.</p>
    <div class="row-line"><b>왼쪽 섬 · 내 방</b><span>레벨 · 해금 · 트로피</span></div>
    <div class="row-line"><b>오른쪽 섬 · 팀 작업실</b><span>고른 공간에서 작업</span></div>
    <div class="row-line"><b>가운데 광장</b><span>여기 (시작점)</span></div>
    <p class="lede" style="margin-top:14px">
      땅을 탭하면 그쪽으로 걸어가고, 방향키 / WASD 로도 움직여요.
      건물 앞에서 <b>E</b> 를 누르면 들어갑니다.
    </p>`
  return wrap
}

/* ----- 작업: 대주제 > 소주제 > 세부 작업 ----- */

const tasksTab = (): HTMLElement => {
  const wrap = h('div')

  const remaining = allTasks()
    .filter((t) => !t.done)
    .map((t) => ({ taskId: t.id, title: t.title, ownerId: t.ownerId, hours: t.hours }))
  const nudge = suggestRebalance(state.members, remaining)
  if (nudge) {
    const box = h('div', { class: 'nudge' })
    box.innerHTML = `
      <b>⚖️ AI 재분배 제안</b>
      <div>${esc(nudge.reason)}</div>
      <div>«${esc(nudge.taskTitle)}» → <b>${esc(memberById(nudge.toId)?.name ?? '')}</b></div>`
    const apply = h('button', { class: 'mini' }, '적용')
    apply.onclick = () => {
      const t = allTasks().find((x) => x.id === nudge.taskId)
      if (t) t.ownerId = nudge.toId
      emit()
    }
    box.appendChild(apply)
    wrap.appendChild(box)
  }

  wrap.appendChild(taskTree())
  return wrap
}

const taskTree = (): HTMLElement => {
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
          <span>${meta.emoji}</span><b>${esc(sub.title)}</b>
          <span class="pct">${pct(sp)}</span>
        </div>
        <div class="bar"><i style="width:${pct(sp)};background:${meta.color}"></i></div>`

      for (const t of sub.tasks) {
        const owner = t.ownerId ? memberById(t.ownerId) : undefined
        const row = h('label', { class: `task ${t.done ? 'done' : ''}` })
        row.innerHTML = `
          <input type="checkbox" ${t.done ? 'checked' : ''} />
          <span>${esc(t.title)}</span>
          <span class="owner">${owner ? esc(owner.name) : '공동'} · ${t.hours}h</span>
          <button class="x" title="삭제">✕</button>`
        row.querySelector<HTMLInputElement>('input')!.onchange = () => {
          toggleTask(t.id)
          save()
        }
        row.querySelector<HTMLButtonElement>('.x')!.onclick = (e) => {
          e.preventDefault()
          removeTask(t.id)
        }
        el.appendChild(row)
      }

      const add = h('div', { class: 'add-row' })
      add.innerHTML = `<input placeholder="세부 작업 추가…" /><button class="mini">+</button>`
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
      <button class="mini">+</button>`
    const si = addSub.querySelector<HTMLInputElement>('input')!
    const sr = addSub.querySelector<HTMLSelectElement>('select')!
    addSub.querySelector('button')!.onclick = () => {
      addSubTopic(topic.id, si.value, sr.value as never)
      si.value = ''
    }
    box.appendChild(addSub)
    wrap.appendChild(box)
  }

  const addTop = h('div', { class: 'add-row' })
  addTop.innerHTML = `<input placeholder="대주제 추가…" /><button class="mini">+</button>`
  const ti = addTop.querySelector<HTMLInputElement>('input')!
  addTop.querySelector('button')!.onclick = () => {
    addTopic(ti.value)
    ti.value = ''
  }
  wrap.appendChild(addTop)
  return wrap
}

const teamList = (): HTMLElement => {
  const wrap = h('div')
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
          <span class="chip">Lv.${info.level}</span>
          ${meta ? `<span class="chip" style="background:${meta.color}">${meta.emoji} ${meta.label}</span>` : ''}
        </div>
        <div class="bar"><i style="width:${pct(ratio)}"></i></div>
        <small>작업 ${mp.done}/${mp.total} · 기여도 ${contribution(m.id)}pt${
          m.bonus > 0 ? ` (가산 +${Math.round(m.bonus * 100)}%)` : ''
        }</small>
      </div>`
    wrap.appendChild(el)
  }
  return wrap
}

/* ----- 회의실: 토론 ----- */

const hallPanel = (): HTMLElement => {
  const wrap = h('div')
  const log = h('div', { class: 'chat-log' })
  for (const msg of state.chat) {
    const who = memberById(msg.authorId)
    const el = h('div', { class: 'msg' })
    el.innerHTML = `
      <b style="color:${who?.avatarColor ?? '#333'}">${esc(who?.name ?? '?')}</b>
      <span>${esc(msg.text)}</span>
      <small>${timeText(msg.at)}</small>`
    log.appendChild(el)
  }
  wrap.appendChild(log)

  const row = h('div', { class: 'add-row' })
  row.innerHTML = `<input placeholder="팀에게 한 마디…" /><button class="mini">보내기</button>`
  const input = row.querySelector<HTMLInputElement>('input')!
  const send = () => {
    if (input.value.trim()) say(input.value)
  }
  row.querySelector('button')!.onclick = send
  input.onkeydown = (e) => {
    if (e.key === 'Enter') send()
  }
  wrap.appendChild(row)
  return wrap
}

/* ----- 발표관: 기피 업무 ----- */

const deckPanel = (): HTMLElement => {
  const wrap = h('div')
  const dreaded = ROLES.filter((r) => r.dreaded)
  const subs = state.project.topics.flatMap((t) => t.subs).filter((s) => dreaded.some((r) => r.key === s.role))

  wrap.innerHTML = `<p class="lede">
    PPT 제작과 발표는 모두가 기피하는 업무라 잘게 쪼개 나눠 맡습니다.
    맡은 사람은 기여도와 경험치에 가산점을 받아요.</p>`

  for (const sub of subs) {
    const meta = roleMeta(sub.role)
    const sp = subProgress(sub.id)
    const el = h('div', { class: 'sub' })
    el.innerHTML = `
      <div class="sub-head"><span>${meta.emoji}</span><b>${esc(sub.title)}</b>
        <span class="pct">${pct(sp)}</span></div>
      <div class="bar"><i style="width:${pct(sp)};background:${meta.color}"></i></div>`
    for (const t of sub.tasks) {
      const owner = t.ownerId ? memberById(t.ownerId) : undefined
      const row = h('label', { class: `task ${t.done ? 'done' : ''}` })
      row.innerHTML = `
        <input type="checkbox" ${t.done ? 'checked' : ''} />
        <span>${esc(t.title)}</span>
        <span class="owner">${owner ? esc(owner.name) : '공동'} · ${t.hours}h</span>`
      row.querySelector<HTMLInputElement>('input')!.onchange = () => {
        toggleTask(t.id)
        save()
      }
      el.appendChild(row)
    }
    wrap.appendChild(el)
  }

  const bonusList = h('div', { class: 'fold-body' })
  bonusList.innerHTML = `<h4 class="sec">가산점 현황</h4>${state.members
    .map(
      (m) =>
        `<div class="row-line"><b>${esc(m.name)}</b><span>${
          m.bonus > 0 ? `+${Math.round(m.bonus * 100)}%` : '—'
        }</span></div>`,
    )
    .join('')}`
  wrap.appendChild(bonusList)
  return wrap
}

/* ----- 자료실 ----- */

const filesPanel = (): HTMLElement => {
  const wrap = h('div')
  wrap.innerHTML = `<p class="lede">결과물을 한곳에 올려두면 각자 필요한 걸 받아갑니다.
    한 명씩 따로 보내줄 필요가 없어요.</p>`

  const list = h('ul', { class: 'files' })
  for (const f of state.files) {
    const li = h('li')
    li.innerHTML = `📎 <span>${esc(f.name)}</span>
      <small>${esc(memberById(f.byId)?.name ?? '')} · ${f.size}</small>`
    list.appendChild(li)
  }
  wrap.appendChild(list)

  const btn = h('button', { class: 'wide' }, '＋ 결과물 올리기')
  btn.onclick = () => {
    state.files.push({
      id: `f${Date.now()}`,
      name: `산출물_${state.files.length + 1}.zip`,
      byId: me().id,
      size: '1.1MB',
      at: Date.now(),
    })
    emit()
  }
  wrap.appendChild(btn)
  return wrap
}

/* ----- 기록관 ----- */

const galleryPanel = (): HTMLElement => {
  const wrap = h('div')
  const elig = trophyEligible()
  wrap.innerHTML = `
    <p class="lede">일정 인원 이상이 참여한 프로젝트를 끝내면 트로피가 남습니다.</p>
    <div class="trophies">
      ${trophies
        .map(
          (t) => `<div class="trophy"><span class="cup">🏆</span>
            <div><b>${esc(t.title)}</b><small>${t.members}명 · ${new Date(t.at).toLocaleDateString('ko-KR')}</small></div>
          </div>`,
        )
        .join('')}
    </div>
    <div class="note ${elig.ok ? 'ok' : ''}">
      <b>${elig.ok ? '수여 가능' : '아직'}</b> ${esc(elig.reason)}
    </div>`
  if (elig.ok) {
    const btn = h('button', { class: 'wide' }, '트로피 받기')
    btn.onclick = () => {
      if (claimTrophy()) emit()
    }
    wrap.appendChild(btn)
  }
  return wrap
}

/* ----- 내 방: 레벨 · 해금 · 꾸미기 ----- */

const swatchRow = (
  label: string,
  colors: string[],
  current: string | null,
  locked: boolean,
  onPick: (c: string | null) => void,
): HTMLElement => {
  const row = h('div', { class: `swatch ${locked ? 'locked' : ''}` })
  row.innerHTML = `<span>${esc(label)}${locked ? ' 🔒' : ''}</span>`
  const bar = h('div', { class: 'sw-bar' })

  const none = h('button', { class: 'sw none', 'aria-pressed': String(current === null) }, '×')
  if (!locked)
    none.onclick = () => {
      onPick(null)
      save()
      emit()
    }
  bar.appendChild(none)

  for (const c of colors) {
    const b = h('button', { class: 'sw', style: `background:${c}`, 'aria-pressed': String(c === current) })
    if (!locked)
      b.onclick = () => {
        onPick(c)
        save()
        emit()
      }
    bar.appendChild(b)
  }
  row.appendChild(bar)
  return row
}

const roomPanel = (): HTMLElement => {
  const wrap = h('div')
  const lv = levelInfo(me().id)
  const next = nextUnlock()

  const head = h('div', { class: 'lvbig' })
  head.innerHTML = `
    <b>Lv.${lv.level}</b>
    <div class="bar"><i style="width:${pct(lv.ratio)}"></i></div>
    <small>${lv.into} / ${lv.need} XP</small>
    ${next ? `<p class="lede">다음 해금 — Lv.${next.level} <b>${esc(next.label)}</b></p>` : ''}`
  wrap.appendChild(head)

  // 동작 그림이 한 벌이라 옷을 갈아입히는 대신 색조로 구분한다
  wrap.appendChild(
    swatchRow('캐릭터 색조', TINTS, myLook.tint, !unlocked('tint'), (c) => {
      myLook.tint = c
    }),
  )

  // 팀 공간 바꾸기 — 처음에는 프로젝트를 만들 때 고르고, 레벨이 오르면 바꿀 수 있다
  const canSwap = unlocked('rooms')
  const spaces = h('div', { class: `swatch ${canSwap ? '' : 'locked'}` })
  spaces.innerHTML = `<span>팀 공간${canSwap ? '' : ' 🔒 (Lv.6)'}</span>`
  const grid = h('div', { class: 'space-grid sm' })
  ROOMS.forEach((name, i) => {
    const b = h('button', {
      class: 'space',
      'aria-pressed': String(state.project.room === i),
      title: name,
    })
    b.innerHTML = `<img src="/rooms/thumb/${i}.webp" alt="" loading="lazy" /><span>${esc(name)}</span>`
    if (canSwap)
      b.onclick = () => {
        state.project.room = i
        save()
        emit()
      }
    grid.appendChild(b)
  })
  spaces.appendChild(grid)
  wrap.appendChild(spaces)

  const tro = h('details', { class: 'fold' })
  tro.innerHTML = '<summary>트로피</summary>'
  tro.appendChild(galleryPanel())
  wrap.appendChild(tro)

  const list = h('div', { class: 'fold-body' })
  list.innerHTML = `<h4 class="sec">해금 목록</h4>
    <ul class="unlocks">
      ${UNLOCKS.map(
        (u) =>
          `<li class="${lv.level >= u.level ? 'on' : ''}"><span>Lv.${u.level}</span>
             <span>${esc(u.label)}</span><span>${lv.level >= u.level ? '해금' : '🔒'}</span></li>`,
      ).join('')}
    </ul>`
  wrap.appendChild(list)
  return wrap
}
