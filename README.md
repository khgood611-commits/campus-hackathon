# 팀퀘스트 (TeamQuest)

> 무임승차 없는 팀플, 역할은 AI가 공정하게.

팀원의 **강점·약점·경험·가용 시간·기피 업무**를 분석해 역할을 나누고,
3D 작업실에 모여 서로의 진척도를 **캐릭터 상태창**으로 확인하는 웹 서비스.

레퍼런스(`code-alone-together`)와 같은 결의 스택 — **Vite + TypeScript + three.js**, 프레임워크 없음.

## 실행

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # 타입체크 + 프로덕션 빌드
```

## 배포 (GitHub → Vercel)

`main` 에 push하면 Vercel이 자동으로 빌드·배포합니다. 설정은 `vercel.json` 에 들어 있어요.

| 항목 | 값 |
| --- | --- |
| Framework Preset | Vite (자동 감지) |
| Install Command | `npm ci` |
| Build Command | `npm run build` (타입체크 포함) |
| Output Directory | `dist` |
| Node | 20 이상 |

**최초 연결 1회만:**

1. [vercel.com/new](https://vercel.com/new) → GitHub 계정 연동 → 이 저장소 Import
2. 설정은 `vercel.json` 을 읽어서 자동으로 채워지므로 그대로 Deploy
3. 이후 `main` push → Production, 다른 브랜치/PR push → Preview URL 자동 생성

> 환경변수는 아직 없음. 나중에 Supabase나 LLM API 키를 붙이면
> Vercel 프로젝트 Settings → Environment Variables 에 넣고,
> 클라이언트에서 쓸 값만 `VITE_` 접두사를 붙입니다 (접두사가 붙은 값은 번들에 그대로 노출되니 비밀키는 금지).

## 화면 흐름

```
랜딩 (프로젝트 생성 / 초대코드)
  └─ 역량 테스트 (서술형 + 역할별 자신감·선호도 + 기피 역할 + 가용 시간)
       └─ AI 역할 배정 (점수 + 근거 + 역할 교환으로 합의)
            └─ 3D 작업실 (이동 · 상태창 · 작업 트리 · 팀 패널 · 토론 · 자료실)
```

## 지금 동작하는 것

| 기능 | 위치 |
| --- | --- |
| 프로젝트 생성 · 초대 코드 · 마감일 | `src/ui/landing.ts` |
| 역량 테스트 (역할별 0~5 + 기피 역할) | `src/ui/survey.ts` |
| AI 역할 추천 + 근거 + 기피 업무 가산점 | `src/ai/assign.ts`, `src/ui/assignView.ts` |
| 역할 교환 / 재배정 | `swapRoles()` in `src/state/store.ts` |
| 대주제 > 소주제 > 작업 3단계 진척도 (추가·삭제·체크) | `src/ui/workspace.ts` |
| 캐릭터 머리 위 말풍선 + 진척도 바 | `src/ui/tags.ts` |
| 역할별 책상 — 모니터 밝기로 진척도 표시 | `src/scene/room.ts` |
| 이동 (WASD / 화살표 / 모바일 조이스틱), `E`로 작업 상태 변경 | `src/scene/controls.ts` |
| 기여도 점수 (완료 시간 × 기피 업무 가산 계수) | `contribution()` in `src/state/store.ts` |
| AI 동적 재분배 제안 | `suggestRebalance()` in `src/ai/assign.ts` |
| 토론 채팅 · 자료실 | `src/ui/workspace.ts` |

## 역할 추천 점수 모델

```
점수 = 역량×0.45 + 선호도×0.35 + 가용시간보정×0.20 − 기피 페널티(1.6)
```

- 탐욕적 최대 점수 매칭으로 1인 1역할 배정
- **아무도 원하지 않는 기피 업무**(PPT·발표)는 전원이 나눠 맡고, 모두에게 기여도 가산점
- 기피한 역할을 떠안은 사람에게는 **기여도 +30%** 가산

> "잘하는 사람에게 몰아주기"가 아니라는 점이 핵심 차별점. 그래서 배정 화면에서 근거를 가장 크게 보여준다.

## 구조

```
src/
├─ main.ts            화면 라우팅 + 렌더 루프 + 카메라/상호작용
├─ style.css          디자인 토큰 + 전체 스타일
├─ state/
│  ├─ types.ts        도메인 타입
│  ├─ roles.ts        역할 7종 정의 (기피 업무 플래그 포함)
│  ├─ store.ts        전역 상태 + 액션 + 진척도/기여도 계산
│  └─ mock.ts         데모용 팀원·작업 데이터
├─ ai/assign.ts       역할 추천 · 재분배 (룰 기반, LLM 교체 지점)
├─ scene/
│  ├─ world.ts        three.js 씬·카메라·조명·렌더 루프
│  ├─ room.ts         작업실 지오메트리 + 역할별 책상
│  ├─ avatar.ts       캐릭터 + 이동 보간
│  └─ controls.ts     키보드 + 모바일 조이스틱
└─ ui/                landing · survey · assignView · workspace · tags · dom
```

## 아직 안 된 것 (다음 스프린트)

- [ ] **실시간 동기화** — 지금은 전부 로컬 상태. Supabase Realtime이나 WebSocket으로 위치·진척도·채팅 공유
- [ ] 로그인 / 프로필 저장
- [ ] LLM 기반 역할 추천 — 현재 `src/ai/assign.ts`는 가중합 스텁. 같은 인터페이스(`Suggestion`)로 교체 가능
- [ ] 프로젝트 주제로부터 **필요 역할·세부 업무 자동 도출**
- [ ] 게임 모드 (기피 업무에 가산점 걸고 뽑기)
- [ ] 자료실 실제 업로드, 마감 임박 알림, 종료 후 개인 리포트

## 조작

- 이동: `W A S D` 또는 화살표 / 모바일은 좌하단 조이스틱
- `E`: 가까운 책상에서 작업 상태 변경 (멀리 있으면 "쉬는 중")
