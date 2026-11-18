// Map-It 관리 화면(/admin) — 화면 코드만 따로 둔 파일. index.js가 그대로 내려보낸다.
// 설계·단계·백엔드와 주고받을 내용: docs/ADMIN_REDESIGN.md, Figma "Admin (백오피스)" 페이지.
//
// String.raw 템플릿이라 역슬래시는 그대로 써도 되지만(정규식 등), 안에서 백틱과
// 달러-중괄호는 쓰면 안 된다 — 그래서 화면 스크립트는 문자열 더하기로만 쓴다.
export const ADMIN_HTML = String.raw`<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Map-It 관리</title>
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin />
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
<style>
  /* 색·간격·글자 크기는 frontend/src/styles/tokens.css 와 같은 값(같은 Figma 변수). */
  :root {
    color-scheme: light;
    --surface: #ffffff; --sunken: #f1f2f3; --mint: #edf8f1;
    --text-primary: #121417; --text-body: #373d47; --text-muted: #676c73;
    --border: #d9d8d4; --accent: #0e8a4c; --accent-pressed: #0b6b3a;
    --warn-text: #b45309; --warn-bg: #fef3c7; --danger: #d14343; --danger-bg: rgba(209, 67, 67, 0.12);
    --blue-text: #2563eb; --blue-bg: #dbeafe; --gray-text: #6b7178;
    --shadow-card: 0 1px 3px rgba(18, 20, 23, 0.08), 0 6px 16px rgba(18, 20, 23, 0.06);
    --shadow-sheet: 0 -2px 24px rgba(18, 20, 23, 0.14), 0 -8px 40px rgba(18, 20, 23, 0.08);
    --font: "Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
  }
  * { box-sizing: border-box; margin: 0; }
  [hidden] { display: none !important; }
  body { font: 400 14px/1.52 var(--font); background: var(--sunken); color: var(--text-body); }
  button, input { font: inherit; color: inherit; }
  button { cursor: pointer; }
  a { color: inherit; text-decoration: none; }

  /* 글자 — Figma 텍스트 스타일 */
  .t-display { font-weight: 700; font-size: 24px; line-height: 1.32; letter-spacing: -0.01em; color: var(--text-primary); }
  .t-title { font-weight: 700; font-size: 19px; line-height: 1.4; color: var(--text-primary); }
  .t-heading { font-weight: 700; font-size: 17px; line-height: 1.44; color: var(--text-primary); }
  .t-body { font-size: 15px; line-height: 1.62; color: var(--text-primary); }
  .t-body-med { font-weight: 500; font-size: 15px; line-height: 1.5; color: var(--text-primary); }
  .t-caption { font-weight: 500; font-size: 13px; line-height: 1.38; }
  .muted { color: var(--text-muted); }
  .danger { color: var(--danger); }
  .warn { color: var(--warn-text); }

  /* 뼈대 — Figma Admin 페이지: 왼쪽 메뉴 240, 위 줄 70 */
  .app { display: flex; min-height: 100vh; }
  .sidebar { flex: none; width: 240px; display: flex; flex-direction: column; gap: 4px; padding: 0 16px 24px; background: var(--surface); border-right: 1px solid var(--border); position: sticky; top: 0; height: 100vh; }
  .logo { flex: none; display: flex; align-items: center; gap: 8px; height: 70px; padding-left: 16px; white-space: nowrap; }
  .logo-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--accent); }
  .nav-group { padding: 16px 16px 6px; }
  .nav-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 44px; padding: 0 12px 0 16px; border-radius: 12px; }
  .nav-item:hover { background: var(--sunken); }
  .nav-item[aria-current="page"] { background: var(--accent); color: #fff; font-weight: 500; font-size: 15px; }
  .count { padding: 2px 8px; border-radius: 999px; background: var(--mint); color: var(--accent); font-weight: 700; font-size: 12px; line-height: 1.28; }
  .nav-item[aria-current="page"] .count { background: var(--surface); }
  .sidebar-spacer { flex: 1; }
  .sidebar-link { display: flex; align-items: center; width: 100%; height: 40px; padding: 0 16px; border: none; border-radius: 12px; background: none; color: var(--text-muted); text-align: left; }
  .sidebar-link:hover { background: var(--sunken); }
  .nav-main, .sidebar-link { gap: 10px; }
  .nav-main { display: flex; align-items: center; }
  .nav-icon { flex: none; }
  /* 메뉴 접기 — 72px 아이콘 줄. 좁은 화면(위쪽 가로 메뉴)에서는 쓰지 않는다. */
  @media (min-width: 901px) {
    .app--rail .sidebar { width: 72px; padding: 0 12px 24px; }
    .app--rail .view { max-width: 1368px; } /* 접어서 생긴 168px를 본문이 쓰게 */
    .app--rail .logo { justify-content: center; padding-left: 0; }
    .app--rail .logo-text, .app--rail .nav-label { display: none; }
    .app--rail .nav-group { padding: 8px 0; }
    .app--rail .nav-group::before { content: ""; display: block; height: 1px; margin: 0 12px; background: var(--border); }
    .app--rail .nav-group--first { padding: 4px 0; }
    .app--rail .nav-group--first::before { display: none; }
    .app--rail .nav-item, .app--rail .sidebar-link { justify-content: center; padding: 0; }
    .app--rail .nav-item { position: relative; }
    .app--rail .nav-item .count { position: absolute; top: 3px; right: 1px; padding: 0 5px; font-size: 11px; }
    .app--rail #railBtn .nav-icon { transform: rotate(180deg); }
    .app--rail [data-tip] { position: relative; }
    .app--rail [data-tip]:hover::after, .app--rail [data-tip]:focus-visible::after {
      content: attr(data-tip); position: absolute; left: calc(100% + 10px); top: 50%; transform: translateY(-50%); z-index: 30;
      padding: 6px 10px; border-radius: 8px; background: var(--text-primary); color: #fff; font-weight: 500; font-size: 13px; line-height: 1.3; white-space: nowrap; pointer-events: none;
    }
  }
  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 70px; padding: 0 32px; background: var(--surface); border-bottom: 1px solid var(--border); position: sticky; top: 0; z-index: 5; }
  .topbar-right { display: flex; align-items: center; gap: 12px; }
  .live { display: flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; background: var(--mint); color: var(--accent); }
  .live::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--accent); }
  .view { display: flex; flex-direction: column; gap: 20px; padding: 32px; max-width: 1200px; width: 100%; }
  .page-title { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .page-title p { margin-top: 4px; }

  /* 조각 */
  .btn { display: inline-flex; align-items: center; justify-content: center; height: 36px; padding: 0 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--text-body); white-space: nowrap; }
  .btn:hover { background: var(--sunken); }
  .btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .btn--primary { border-color: var(--accent); background: var(--accent); color: #fff; }
  .btn--primary:hover { background: var(--accent-pressed); }
  .btn--danger { border-color: var(--danger); color: var(--danger); }
  .btn--ghost { border-color: transparent; background: none; color: var(--accent); }
  .btn--lg { height: 44px; }
  .link { padding: 4px 0; border: none; background: none; font-weight: 500; font-size: 13px; color: var(--accent); white-space: nowrap; }
  .link:hover { text-decoration: underline; }
  .link.danger { color: var(--danger); }
  .link.muted { color: var(--text-muted); }
  .label { display: inline-block; padding: 4px 10px; border-radius: 6px; font-weight: 700; font-size: 12px; line-height: 1.28; white-space: nowrap; }
  .label--wait { background: var(--warn-bg); color: var(--warn-text); }
  .label--done { background: var(--mint); color: var(--accent); }
  .label--fail { background: var(--danger-bg); color: var(--danger); }
  .label--info { background: var(--blue-bg); color: var(--blue-text); }
  .label--neutral { background: var(--sunken); color: var(--gray-text); }
  .card { background: var(--surface); border-radius: 16px; padding: 24px; }
  .empty { padding: 48px 24px; text-align: center; color: var(--text-muted); }
  .input { height: 40px; padding: 0 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--sunken); color: var(--text-primary); min-width: 0; }
  .input:focus { outline: 2px solid var(--accent); outline-offset: -2px; background: var(--surface); }
  .check { width: 18px; height: 18px; accent-color: var(--accent); cursor: pointer; }
  .segment { display: inline-flex; gap: 4px; padding: 4px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
  .segment button { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 14px; border: none; border-radius: 9px; background: none; }
  .segment button:hover { background: var(--sunken); }
  .segment button[aria-pressed="true"] { background: var(--accent); color: #fff; font-weight: 500; font-size: 15px; }
  .segment .count { background: var(--sunken); color: var(--text-muted); }
  .segment button[aria-pressed="true"] .count { background: var(--surface); color: var(--accent); }
  .segment--sm button { height: 32px; padding: 0 12px; font-weight: 500; font-size: 13px; color: var(--text-muted); }
  .segment--sm button[aria-pressed="true"] { background: var(--mint); color: var(--accent); font-size: 13px; }

  /* 표 */
  .table-card { background: var(--surface); border-radius: 16px; overflow-x: auto; }
  table { width: 100%; min-width: 760px; border-collapse: collapse; } /* 좁은 화면에서는 표만 옆으로 민다 */
  th { padding: 14px 8px; font-weight: 500; font-size: 13px; color: var(--text-muted); text-align: left; white-space: nowrap; }
  td { padding: 16px 8px; border-top: 1px solid var(--border); vertical-align: top; }
  th:first-child, td:first-child { padding-left: 20px; }
  th:last-child, td:last-child { padding-right: 20px; }
  tr.selected td { background: var(--mint); }
  tr.raw-row td { padding: 0; background: var(--sunken); }
  .raw-inline { padding: 14px 24px 16px 66px; }
  .raw-inline-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .raw-inline-body { max-height: 240px; margin-top: 8px; overflow-y: auto; white-space: pre-wrap; word-break: break-word; line-height: 1.6; color: var(--text-primary); user-select: text; }
  .cell-actions { display: flex; justify-content: flex-end; gap: 12px; white-space: nowrap; }
  .cell-title { font-weight: 500; font-size: 15px; color: var(--text-primary); word-break: break-word; }
  .nowrap { white-space: nowrap; }
  .labels { display: flex; flex-wrap: wrap; gap: 6px; }
  .table-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .pagination { display: flex; gap: 4px; }
  .pagination button { width: 32px; height: 32px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); font-weight: 500; font-size: 13px; }
  .pagination button[aria-current="page"] { border-color: var(--accent); background: var(--accent); color: #fff; }
  .pagination button:disabled { opacity: 0.4; cursor: default; }

  /* 현황 */
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; }
  .stat { display: flex; flex-direction: column; gap: 8px; padding: 20px; border-radius: 16px; background: var(--surface); }
  .stat-value { display: flex; align-items: baseline; gap: 4px; }
  .columns { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 16px; align-items: start; }
  .card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; }
  .bars { display: flex; align-items: flex-end; gap: 4px; height: 220px; }
  .bar { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 6px; height: 100%; min-width: 0; font-weight: 500; font-size: 12px; color: var(--text-muted); }
  .bar i { display: block; width: 100%; min-height: 3px; border-radius: 4px 4px 0 0; background: rgba(14, 138, 76, 0.35); }
  .bar--now i { background: var(--accent); }
  .bar--now b { color: var(--accent); }
  .bar--empty i { background: var(--border); }
  .bar b { font-weight: 500; }
  .todo { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 0; border-top: 1px solid var(--border); }
  .todo:first-of-type { border-top: none; }
  .todo:hover .t-body-med { color: var(--accent); }
  .todo-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .todo > div { min-width: 0; }

  /* 행사 */
  .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .toolbar .input { width: 300px; }
  .toggle { display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); font-weight: 500; font-size: 13px; cursor: pointer; }
  #evBody { display: flex; flex-direction: column; gap: 20px; }
  .bulk { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 52px; padding: 8px 12px 8px 20px; border-radius: 12px; background: var(--mint); }
  .bulk .t-body-med { color: var(--accent); }
  .bulk .btn--danger { background: var(--surface); }
  .bulk-actions { display: flex; gap: 8px; }

  /* 제보함 */
  .tabs-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
  .report-cards { display: flex; flex-direction: column; gap: 12px; }
  .report-card { display: flex; flex-direction: column; gap: 14px; padding: 20px 24px 16px; border-radius: 16px; background: var(--surface); }
  .report-top { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 16px; }
  .report-event { flex: 1; min-width: 240px; display: flex; flex-direction: column; gap: 6px; }
  .report-title { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .report-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .report-rows { display: flex; flex-direction: column; gap: 8px; padding-top: 14px; border-top: 1px solid var(--border); }
  .report-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .report-row > span { min-width: 0; word-break: break-word; }
  .report-row b { margin-right: 10px; font-weight: 500; font-size: 13px; color: var(--text-body); }
  .sub-rest { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 360px; }
  .sub-extra { display: inline-block; margin-top: 6px; padding: 4px 10px; border-radius: 6px; background: var(--sunken); font-weight: 500; font-size: 13px; }
  .sub-full { padding: 12px 14px; border-radius: 8px; background: var(--sunken); white-space: pre-wrap; word-break: break-word; color: var(--text-primary); }
  .feedback { display: flex; flex-wrap: wrap; align-items: center; gap: 24px; padding: 18px 24px; border-top: 1px solid var(--border); }
  .feedback:first-child { border-top: none; }
  .feedback > div:first-child { flex: 1; min-width: 240px; }
  .feedback p.t-body { white-space: pre-wrap; word-break: break-word; }
  .feedback-actions { display: flex; gap: 8px; }

  /* 설정 */
  .fields { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; margin: 16px 0; }
  .field { display: flex; flex-direction: column; gap: 6px; }
  .field--grow { flex: 1; min-width: 200px; }
  .field-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 22px; }
  .field-note { display: inline-flex; align-items: center; gap: 8px; }
  .field-note .link { padding: 0; font-size: 12px; }
  .field .input[type="color"] { width: 72px; padding: 4px; }
  .setting-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 24px; }
  .setting-row > div:first-child { flex: 1; min-width: 240px; }
  .buttons { display: flex; gap: 8px; }

  /* 제목 바로 고치기 · 행사 수정 창 (Figma 285:2, 286:39) */
  .title-btn { padding: 0; border: none; background: none; text-align: left; cursor: text; }
  .title-btn:hover { color: var(--accent); text-decoration: underline; text-decoration-style: dotted; text-underline-offset: 4px; }
  .title-edit { display: flex; flex-direction: column; gap: 4px; }
  .title-edit .input { height: 36px; background: var(--surface); outline: 2px solid var(--accent); outline-offset: -2px; }
  .scrim.scrim--drawer { z-index: 15; align-items: stretch; justify-content: flex-end; padding: 0; } /* 확인 창(.scrim, 20)보다 아래 */
  .drawer { width: min(480px, 100%); background: var(--surface); box-shadow: var(--shadow-sheet); }
  .drawer-form { display: flex; flex-direction: column; height: 100%; }
  .drawer--wide { display: flex; width: min(960px, 100%); }
  .drawer--wide .drawer-form { flex: none; width: 480px; max-width: 100%; }
  .drawer-head-actions { display: flex; align-items: center; gap: 12px; }
  .raw-pane { flex: 1; min-width: 0; display: flex; flex-direction: column; background: var(--sunken); border-right: 1px solid var(--border); }
  .raw-pane[hidden] { display: none; }
  .raw-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 70px; padding: 0 24px; border-bottom: 1px solid var(--border); }
  .raw-title { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
  .raw-actions { display: flex; align-items: center; gap: 14px; flex: none; }
  .raw-body { flex: 1; overflow-y: auto; padding: 20px 24px; white-space: pre-wrap; word-break: break-word; line-height: 1.65; color: var(--text-primary); user-select: text; }
  .drawer-head { display: flex; align-items: center; justify-content: space-between; height: 70px; padding: 0 24px; border-bottom: 1px solid var(--border); }
  .drawer-close { width: 36px; height: 36px; border: none; border-radius: 8px; background: none; color: var(--text-muted); }
  .drawer-close:hover { background: var(--sunken); }
  .drawer-body { flex: 1; display: flex; flex-direction: column; gap: 18px; padding: 24px; overflow-y: auto; }
  .input--area { height: 160px; padding: 10px 12px; resize: vertical; line-height: 1.52; font-family: inherit; font-size: 14px; }
  .area-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .tool-green { color: var(--accent-pressed); font-weight: 700; }
  .btn--small { height: 30px; padding: 0 10px; font-size: 13px; }
  .btn--small b { font-weight: 700; }
  .preview { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
  .preview-body { padding: 12px 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--text-primary); line-height: 1.52; word-break: break-word; }
  .preview-body strong { font-weight: 700; }
  .pv-line + .pv-line { margin-top: 4px; }
  .pv-line--time { display: flex; gap: 8px; }
  .pv-time { flex: none; min-width: 44px; font-weight: 700; color: var(--accent-pressed); white-space: nowrap; }
  .pv-line--item { padding-left: 8px; color: var(--text-body); }
  .pv-gap { height: 6px; }
  .pv-h { font-weight: 700; }
  .pv-line + .pv-h { margin-top: 10px; }
  .pv-li { display: flex; gap: 8px; padding-left: 2px; }
  .pv-dot { flex: none; color: var(--text-body); }
  .pv-green { font-weight: 700; color: var(--accent-pressed); }
  .pv-link { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; word-break: break-all; }
  .drawer-info { display: flex; flex-direction: column; gap: 10px; padding: 14px; border-radius: 8px; background: var(--sunken); }
  .drawer-info > div { display: flex; gap: 12px; }
  .drawer-info > div > span:first-child { flex: none; width: 36px; }
  .drawer-info .end-link { margin-left: auto; padding: 0; }
  .drawer-info > div.run-mode { align-items: flex-start; }
  .run-options { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
  .run-opt { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); cursor: pointer; }
  .run-opt:has(input:checked) { border-color: var(--accent); background: var(--mint); }
  .run-opt:has(input:disabled) { cursor: default; opacity: 0.6; }
  .run-opt input { margin-top: 3px; accent-color: var(--accent); }
  .run-text { display: flex; flex-direction: column; gap: 2px; }
  .run-title { font-weight: 500; color: var(--text-primary); }
  .drawer-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 24px; border-top: 1px solid var(--border); }

  /* 들어가기 · 확인 창 · 알림 */
  .gate { display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 16px; }
  .gate-card { display: flex; flex-direction: column; gap: 20px; width: min(400px, 100%); padding: 32px; border-radius: 16px; background: var(--surface); box-shadow: var(--shadow-card); }
  .gate-card .logo { height: auto; padding: 0; }
  .scrim { position: fixed; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(18, 20, 23, 0.45); }
  .dialog { display: flex; flex-direction: column; gap: 12px; width: min(420px, 100%); padding: 24px; border-radius: 16px; background: var(--surface); box-shadow: var(--shadow-sheet); }
  .dialog .buttons { justify-content: flex-end; margin-top: 8px; }
  .toast { position: fixed; left: 50%; bottom: 32px; z-index: 30; transform: translateX(-50%); max-width: calc(100% - 32px); padding: 12px 16px; border-radius: 12px; background: var(--text-primary); color: #fff; box-shadow: var(--shadow-card); }
  .toast--error { background: var(--danger); }

  /* 좁은 화면 — 메뉴를 위로 올린다(휴대폰으로 급히 확인할 때) */
  @media (max-width: 900px) {
    .app { flex-direction: column; }
    .sidebar { position: static; flex-direction: row; align-items: center; width: 100%; height: auto; padding: 8px 12px; gap: 4px; overflow-x: auto; border-right: none; border-bottom: 1px solid var(--border); }
    .sidebar .logo { height: 44px; padding: 0 8px; }
    .nav-group, .sidebar-spacer, .sidebar-link { display: none; }
    .nav-icon { display: none; }
    .nav-item { flex: none; }
    .topbar { position: static; height: 56px; padding: 0 16px; }
    .view { padding: 20px 16px; }
    .columns { grid-template-columns: minmax(0, 1fr); }
    .toolbar .input { width: 100%; }
    .drawer--wide { flex-direction: column; width: 100%; }
    .drawer--wide .drawer-form { width: 100%; flex: 1; min-height: 0; }
    .raw-pane { flex: none; max-height: 38vh; border-right: none; border-bottom: 1px solid var(--border); }
    .raw-head { height: 52px; padding: 0 16px; }
    .raw-body { padding: 14px 16px; }
  }
  /* 10·11 직접 등록 — 한 곳 · 구간 (Figma Admin 357:573) */
  body.cr-open { overflow: hidden; }
  .creator { position: fixed; inset: 0; z-index: 14; background: var(--sunken); } /* 수정 창(15)·확인 창(20)보다 아래 */
  .cr { display: flex; flex-direction: column; height: 100%; }
  .cr-top { flex: none; display: flex; align-items: center; gap: 16px; padding: 12px 24px; background: var(--surface); border-bottom: 1px solid var(--border); }
  .cr-top-title { flex: 1; min-width: 0; }
  .cr-top .buttons { display: flex; gap: 8px; }
  .cr-body { flex: 1; min-height: 0; display: flex; }
  .cr-raw { flex: none; width: 340px; display: flex; flex-direction: column; background: var(--surface); border-right: 1px solid var(--border); }
  .cr-map { position: relative; flex: 1; min-width: 0; background: #e8eaed; }
  .cr-map-canvas { position: absolute; inset: 0; }
  .cr-map-top { position: absolute; top: 16px; left: 16px; right: 16px; z-index: 5; display: flex; pointer-events: none; }
  .cr-map-bottom { position: absolute; bottom: 16px; left: 16px; right: 72px; z-index: 5; display: flex; pointer-events: none; }
  .cr-map-top > *, .cr-map-bottom > * { pointer-events: auto; }
  .cr-map-msg { position: absolute; inset: 0; z-index: 6; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 24px; text-align: center; background: #e8eaed; }
  .cr-chip { display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 999px; background: var(--surface); box-shadow: 0 2px 8px rgba(18, 20, 23, 0.16); color: var(--text-primary); font-size: 13px; font-weight: 500; }
  .cr-chip .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }
  .cr-chip .dot--zone { width: 8px; height: 8px; background: #e07b00; }
  .cr-chip--tools { padding: 6px 6px 6px 16px; border-radius: 12px; }
  .cr-chip--note { border-radius: 8px; padding: 6px 10px; font-size: 12px; font-weight: 400; color: var(--text-body); }
  .cr-snap { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 12px; background: var(--surface); box-shadow: 0 2px 8px rgba(18, 20, 23, 0.16); color: var(--text-primary); }
  .cr-snap-btns { display: flex; gap: 8px; }
  .opt { height: 32px; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); font-size: 13px; }
  .opt--on { border-color: var(--accent); background: var(--mint); color: var(--accent); font-weight: 600; }
  .cr-form { flex: none; width: 460px; display: flex; flex-direction: column; gap: 16px; padding: 24px; overflow-y: auto; background: var(--surface); border-left: 1px solid var(--border); }
  .cr-seg { display: flex; gap: 2px; padding: 3px; border-radius: 10px; background: var(--sunken); }
  .cr-seg button { flex: 1; height: 34px; border: none; border-radius: 8px; background: none; color: var(--text-muted); font-size: 13px; }
  .cr-seg button[aria-pressed="true"] { background: var(--surface); color: var(--text-primary); font-weight: 600; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12); }
  .cr-cats { display: flex; flex-wrap: wrap; gap: 6px; }
  .cat { height: 32px; padding: 0 12px; border: 1px solid var(--border); border-radius: 999px; background: var(--surface); font-size: 13px; color: var(--text-body); }
  .cat[aria-pressed="true"] { border-color: var(--accent); background: var(--mint); color: var(--accent); font-weight: 600; }
  .cat--zone[aria-pressed="true"] { border-color: #e07b00; background: #fff4e5; color: #b45309; }
  .cat:disabled, .cr-form .input:disabled { opacity: 0.6; cursor: default; }
  .two { display: flex; gap: 12px; }
  .two > .field { flex: 1; min-width: 0; }
  .cr-hint { margin-top: -8px; }
  .cr-loc { display: flex; flex-direction: column; gap: 2px; padding: 12px 14px; border-radius: 10px; background: var(--mint); color: var(--accent); }
  .cr-loc--empty { background: var(--sunken); color: var(--text-muted); font-size: 13px; }
  .cr-radio { flex-wrap: wrap; }
  .cr-radio > span { display: flex; flex-direction: column; flex: 1; min-width: 0; gap: 2px; }
  .cr-select { margin-top: 6px; height: 36px; }
  .cr-pts { list-style: none; padding: 0; border: 1px solid var(--border); border-radius: 10px; }
  .cr-pt { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 10px; }
  .cr-pt + .cr-pt { border-top: 1px solid var(--border); }
  .cr-pt--moving { background: #fff4e5; }
  .cr-pt-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .cr-pt-label { height: 30px; padding: 0 8px; font-size: 13px; }
  .cr-num { flex: none; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; background: #e07b00; color: #fff; font-size: 11px; font-weight: 700; }
  .cr-num--end { background: #fff; color: #e07b00; box-shadow: inset 0 0 0 2px #e07b00; }
  .icon-btn { width: 28px; height: 28px; border: none; border-radius: 6px; background: none; color: var(--text-muted); }
  .icon-btn:hover:not(:disabled) { background: var(--sunken); }
  .icon-btn:disabled { color: var(--border); cursor: default; }
  .cr-pin { width: 28px; height: 36px; background: center / contain no-repeat url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 31 39.5'%3E%3Cpath d='M15.5 1.5C7.8 1.5 1.5 7.8 1.5 15.5C1.5 25.3 15.5 38 15.5 38C15.5 38 29.5 25.3 29.5 15.5C29.5 7.8 23.2 1.5 15.5 1.5Z' fill='%230e8a4c' stroke='white' stroke-width='2.5'/%3E%3Ccircle cx='15.5' cy='15.5' r='4.2' fill='white'/%3E%3C/svg%3E"); filter: drop-shadow(0 2px 3px rgba(18, 20, 23, 0.3)); }
  .cr-ghost { width: 12px; height: 12px; border: 2px dashed var(--text-muted); border-radius: 50%; }
  .cr-dot { width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; border: 2px solid #fff; border-radius: 50%; background: #e07b00; color: #fff; font: 700 12px/1 var(--font); box-shadow: 0 2px 6px rgba(18, 20, 23, 0.25); }
  .cr-dot--end { background: #fff; border-color: #e07b00; color: #e07b00; }
  .cr-dot--moving { outline: 3px solid rgba(224, 123, 0, 0.35); }
  .zone-row-title { display: flex; align-items: center; gap: 12px; }
  .zone-thumb { flex: none; display: block; border-radius: 8px; }
  .zone-row-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .zone-tag { display: inline-block; margin-right: 6px; padding: 1px 6px; border-radius: 6px; background: #fff4e5; color: #b45309; font-size: 12px; font-weight: 700; vertical-align: 1px; }
  .zone-route { font-size: 13px; color: var(--text-body); }
  .food-check { display: flex; align-items: center; gap: 8px; }
  #edFood, #crFood { display: flex; flex-direction: column; gap: 8px; }
  @media (max-width: 900px) {
    .cr-top { flex-wrap: wrap; padding: 10px 16px; }
    .cr-body { flex-direction: column; overflow-y: auto; }
    .cr-raw { width: auto; max-height: 30vh; border-right: none; border-bottom: 1px solid var(--border); }
    .cr-map { flex: none; height: 55vh; }
    .cr-form { width: auto; overflow: visible; border-left: none; padding: 16px; }
    .cr-chip { white-space: normal; }
  }
</style>
</head>
<body>

<div id="gate" class="gate" hidden>
  <form id="gateForm" class="gate-card">
    <div class="logo"><span class="logo-dot"></span><span class="t-title">Map-It</span><span class="t-caption muted">관리</span></div>
    <div>
      <p class="t-heading">관리자 시크릿을 입력해 주세요</p>
      <p class="muted" style="margin-top:6px">한 번 입력하면 이 브라우저에 저장돼요.</p>
    </div>
    <input id="secret" class="input" type="password" autocomplete="current-password" aria-label="관리자 시크릿" />
    <p id="gateError" class="t-caption danger" role="alert" hidden></p>
    <button class="btn btn--primary btn--lg" type="submit">들어가기</button>
  </form>
</div>

<div id="app" class="app" hidden>
  <aside class="sidebar">
    <div class="logo"><span class="logo-dot"></span><span class="t-title logo-text">Map-It</span><span class="t-caption muted logo-text">관리</span></div>
    <div class="nav-group nav-group--first t-caption muted"><span class="nav-label">운영</span></div>
    <a class="nav-item" href="#/overview" data-route="overview" data-tip="현황"><span class="nav-main"><svg class="nav-icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="5.5" height="5.5" rx="1.2"/><rect x="11.5" y="3" width="5.5" height="5.5" rx="1.2"/><rect x="3" y="11.5" width="5.5" height="5.5" rx="1.2"/><rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1.2"/></svg><span class="nav-label">현황</span></span></a>
    <a class="nav-item" href="#/events" data-route="events" data-tip="행사"><span class="nav-main"><svg class="nav-icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="14" height="12.5" rx="2"/><path d="M3 8.5h14M7 2.5v4M13 2.5v4"/></svg><span class="nav-label">행사</span></span></a>
    <a class="nav-item" href="#/inbox" data-route="inbox" data-tip="제보함"><span class="nav-main"><svg class="nav-icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11.5l2-7h10l2 7v4.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M3 11.5h4l1 2h4l1-2h4"/></svg><span class="nav-label">제보함</span></span><span id="navInboxCount" class="count" hidden></span></a>
    <div class="nav-group t-caption muted"><span class="nav-label">기타</span></div>
    <a class="nav-item" href="#/survey" data-route="survey" data-tip="설문"><span class="nav-main"><svg class="nav-icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3.5" width="12" height="14" rx="2"/><path d="M7 8h6M7 11h6M7 14h3.5"/></svg><span class="nav-label">설문</span></span></a>
    <a class="nav-item" href="#/settings" data-route="settings" data-tip="설정"><span class="nav-main"><svg class="nav-icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 6h7.5M15 6h1.5M3.5 14h1.5M9 14h7.5"/><circle cx="13" cy="6" r="2"/><circle cx="7" cy="14" r="2"/></svg><span class="nav-label">설정</span></span></a>
    <div class="sidebar-spacer"></div>
    <button id="railBtn" class="sidebar-link" type="button" aria-label="메뉴 접기" data-tip="메뉴 펼치기"><svg class="nav-icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.5 5l-5 5 5 5M15.5 5l-5 5 5 5"/></svg><span class="nav-label">메뉴 접기</span></button>
    <a class="sidebar-link" href="https://mapit.recogin.workers.dev/" target="_blank" rel="noopener" data-tip="사용자 화면 열기"><svg class="nav-icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3.5M11.5 4H16v4.5M16 4l-7 7"/></svg><span class="nav-label">사용자 화면 열기</span></a>
    <button id="logoutBtn" class="sidebar-link" type="button" data-tip="나가기"><svg class="nav-icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3M12 6.5l3.5 3.5-3.5 3.5M15.5 10H8"/></svg><span class="nav-label">나가기</span></button>
  </aside>
  <div class="main">
    <header class="topbar">
      <span id="loadedAt" class="t-caption muted"></span>
      <div class="topbar-right">
        <span class="live t-caption">지금 접속 <span id="activeUsers">-</span>명</span>
        <button id="refreshBtn" class="btn" type="button">새로 고침</button>
      </div>
    </header>
    <main id="view" class="view"></main>
  </div>
</div>

<div id="confirm" class="scrim" hidden>
  <div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle" aria-describedby="confirmDesc">
    <p id="confirmTitle" class="t-heading"></p>
    <p id="confirmDesc" class="muted"></p>
    <div class="buttons">
      <button id="confirmCancel" class="btn" type="button">취소</button>
      <button id="confirmOk" class="btn btn--primary" type="button"></button>
    </div>
  </div>
</div>
<div id="creator" class="creator" hidden></div>
<div id="drawer" class="scrim scrim--drawer" hidden></div>
<div id="toast" class="toast" role="status" hidden></div>

<script>
  // Map-It 관리 화면 — Figma "Admin (백오피스)" 페이지(284:2) 시안 1단계.
  // 설계·남은 일·백엔드와 주고받을 내용은 docs/ADMIN_REDESIGN.md.
  // 이 파일은 String.raw 템플릿 안에 들어가므로 백틱과 달러-중괄호를 쓰지 말 것.

  var LS_KEY = "mapit_admin_secret";
  var PAGE_SIZE = 20;
  // 종료 제보가 몇 건이 쌓여도 사용자 화면은 자동으로 "종료됨"이 되지 않는다(2026-10-07).
  // 종료 여부는 관리자가 "종료 처리"로 정한다.
  // 백엔드에 기능이 생기면 true로 — docs/ADMIN_REDESIGN.md "2단계".
  var CAN = {
    edit: true,    // PATCH /admin/markers/:id { title?, summary? } — 제목·내용 고치기
    expire: false, // POST /admin/markers/:id/expire — 지도에서 내리고 며칠 남겨 두기
    bold: true,    // 내용의 **굵게** 표시 — 사용자 화면이 같은 규칙으로 그리게 된 뒤에 켠다(docs/OPEN_ITEMS.md 3절)
    rich: true,    // 내용의 초록(==글자==)·링크([글자](주소))·목록(- )·작은 제목(## ) — 사용자 화면(F6)이 배포된 뒤에 켠다
    create: true,  // POST /admin/markers · PUT·DELETE /admin/zones/:id · GET /admin/buildings — 직접 등록(한 곳·구간). B12 배포 완료(2026-10-18)
    end: true,     // POST /admin/markers/:id/end — 관리자 종료 처리(회색 핀으로 3일 남음). 되돌리기는 reset-field(expires_at)
  };
  var TITLE_MAX = 120;   // 자동 추출기가 제목을 자르는 길이(core/regex_utils.py _TITLE_MAX_LEN)와 같게
  var SUMMARY_MAX = 2000;

  var S = { markers: [], reports: [], feedback: [], submissions: [], sus: null, hours: [], special: null, buildings: null, sources: [], refByClient: {} };
  var U = { route: "overview", inboxTab: "field", evPeriod: "upcoming", evSearch: "", evFixOnly: false, evSelected: {}, evPage: 1, subOpen: {},
    evEditing: null, evDraft: "", drawerId: null, rawRowId: null };

  var $ = function (id) { return document.getElementById(id); };
  var view = $("view");

  /* ---------- 공통 ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  // 원문 주소는 사용자 제보에서 올 수도 있다 — http(s)만 링크로 만든다(javascript: 등 차단).
  function isWebLink(url) { return /^https?:\/\//i.test(url || ""); }
  function authHeaders(extra) {
    return Object.assign({ Authorization: "Bearer " + (localStorage.getItem(LS_KEY) || "") }, extra || {});
  }
  async function api(path, opts) {
    opts = opts || {};
    var headers = authHeaders(opts.body ? { "Content-Type": "application/json" } : null);
    var res = await fetch(path, { method: opts.method || "GET", headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined, cache: "no-store" });
    if (res.status === 401) { showGate("시크릿이 맞지 않아요. 다시 입력해 주세요."); throw new Error("unauthorized"); }
    if (!res.ok) throw new Error("요청 실패 (" + res.status + ")");
    return res.json();
  }

  var toastTimer = null;
  function toast(message, isError) {
    var el = $("toast");
    el.textContent = message;
    el.className = "toast" + (isError ? " toast--error" : "");
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3500);
  }
  // 지우는 동작 앞에 띄우는 확인 창. 확인을 누르면 true.
  function ask(title, desc, okLabel, danger) {
    return new Promise(function (resolve) {
      $("confirmTitle").textContent = title;
      $("confirmDesc").textContent = desc;
      var ok = $("confirmOk");
      ok.textContent = okLabel;
      ok.className = "btn " + (danger ? "btn--danger" : "btn--primary");
      $("confirm").hidden = false;
      $("confirmCancel").focus();
      function close(result) {
        $("confirm").hidden = true;
        ok.onclick = null; $("confirmCancel").onclick = null; document.removeEventListener("keydown", onKey);
        resolve(result);
      }
      function onKey(e) { if (e.key === "Escape") close(false); }
      ok.onclick = function () { close(true); };
      $("confirmCancel").onclick = function () { close(false); };
      document.addEventListener("keydown", onKey);
    });
  }
  // 한 가지 일을 하고 목록을 다시 불러온다. 실패하면 알림만 띄운다.
  async function act(fn, doneMessage) {
    try {
      await fn();
      await loadAll(true);
      if (doneMessage) toast(doneMessage);
    } catch (e) {
      if (e.message !== "unauthorized") toast("처리하지 못했어요. 잠시 뒤 다시 해 주세요.", true);
    }
  }

  /* ---------- 날짜 ---------- */
  var WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
  function kstNow() { return new Date(Date.now() + 9 * 3600000); } // UTC 필드로 읽으면 한국 시각
  function kstDateStr(d) { return d.toISOString().slice(0, 10); }
  function fmtDate(dateStr) {
    if (!dateStr) return "";
    var d = new Date(dateStr + "T00:00:00Z");
    if (isNaN(d)) return dateStr;
    return (d.getUTCMonth() + 1) + "월 " + d.getUTCDate() + "일 (" + WEEKDAYS[d.getUTCDay()] + ")";
  }
  function isMultiDay(m) { return !!(m.date_end && m.date_end !== m.date_start); }
  function fmtWhen(m) {
    var date = fmtDate(m.date_start);
    if (m.date_end && m.date_end !== m.date_start) date += " ~ " + fmtDate(m.date_end);
    var time = m.time_start ? (m.time_end && m.time_end !== m.time_start ? m.time_start + "–" + m.time_end : m.time_start) : "";
    if (time && m.daily_recurring && isMultiDay(m)) time = "매일 " + time;
    return [date, time].filter(Boolean).join(" · ");
  }
  // 제보·제출이 들어온 시각: 오늘 16:05 / 어제 13:55 / 10월 2일
  function fmtAgo(iso) {
    if (!iso) return "";
    var t = new Date(iso);
    if (isNaN(t)) return "";
    var k = new Date(t.getTime() + 9 * 3600000);
    var day = kstDateStr(k), today = kstDateStr(kstNow()), yesterday = kstDateStr(new Date(kstNow().getTime() - 86400000));
    var hm = String(k.getUTCHours()).padStart(2, "0") + ":" + String(k.getUTCMinutes()).padStart(2, "0");
    if (day === today) return "오늘 " + hm;
    if (day === yesterday) return "어제 " + hm;
    return (k.getUTCMonth() + 1) + "월 " + k.getUTCDate() + "일";
  }
  function eventEnd(m) {
    return new Date((m.date_end || m.date_start) + "T" + (m.time_end || "23:59") + ":00+09:00");
  }
  // 끝난 행사 — 서버가 ended를 내려 주면 그 값을(관리자가 종료 처리한 행사 포함), 없으면 날짜·시간으로.
  function isPast(m) { return typeof m.ended === "boolean" ? m.ended : eventEnd(m).getTime() < Date.now(); }
  function place(m) {
    var parts = [m.building_name || m.location_raw, m.building_name ? m.room : null].filter(Boolean);
    return parts.join(" · ");
  }

  /* ---------- 행사 상태 ---------- */
  // 자동으로 읽은 제목에 날짜·메일 머리말 등이 그대로 붙은 경우 — 사람이 봐야 함.
  var TITLE_SUSPECT = /^\s*(?:re|fwd?)\s*:|\d{4}\s*[.\-\/]\s*\d{1,2}\s*[.\-\/]\s*\d{1,2}|\d{1,2}:\d{2}|안내\s*드립니다|^\s*\[[^\]]*\]\s*$|제목 미상/i;
  function markerFlags(m) {
    var flags = [];
    if (m.ended_reports > 0) flags.push(["wait", "종료 제보 " + m.ended_reports]);
    if (m.location_changed) flags.push(["info", "장소변경"]);
    if (m.lat == null || m.lng == null) flags.push(["neutral", "좌표 없음"]);
    if (TITLE_SUSPECT.test(m.title || "")) flags.push(["neutral", "제목 확인"]);
    return flags;
  }
  function needsFix(m) { return markerFlags(m).length > 0; }
  // ----- 식사·간식 제공(B13) — 칸이 응답에 없으면(배포 전) 화면에서 전부 숨긴다 -----
  var FOOD_VALUES = ["간식", "식사"];
  function foodOn() { return S.markers.some(function (m) { return Object.prototype.hasOwnProperty.call(m, "food"); }); }
  function foodNeedsCheck(m) { return !!m.food && handEdited(m).indexOf("food") < 0; } // 자동으로 채운 값을 사람이 아직 안 봄
  function foodLabels(m) {
    if (!foodOn() || !m.food) return [];
    return [["done", (m.food === "식사" ? "식사" : "간식"), m.food_note || ""]].concat(foodNeedsCheck(m) ? [["wait", "확인 필요", "자동으로 읽은 값 — 수정 창에서 맞는지 확인해 주세요"]] : []);
  }
  function catPickerHtml(cur, act) {
    return '<div class="cr-cats" role="group" aria-label="분류">' + CATEGORIES.map(function (c) {
      return '<button type="button" class="cat' + (c === "공사/통제" ? " cat--zone" : "") + '" data-act="' + act + '" data-v="' + esc(c) + '" aria-pressed="' + (cur === c) + '" title="' + esc(CATEGORY_TIPS[c] || "") + '">' + esc(c) + "</button>";
    }).join("") + "</div>";
  }
  function foodPickerHtml(cur, note, act, noteId) {
    return '<div class="cr-seg" role="radiogroup" aria-label="식사·간식 제공">' + [["", "없음"], ["간식", "간식"], ["식사", "식사"]].map(function (o) {
      return '<button type="button" data-act="' + act + '" data-v="' + o[0] + '" aria-pressed="' + ((cur || "") === o[0]) + '">' + o[1] + "</button>";
    }).join("") + "</div>" +
      '<input id="' + noteId + '" class="input" maxlength="80" placeholder="메모 — 예: 도시락 · 선착순 50명, 사전 신청" value="' + esc(note || "") + '"' + (cur ? "" : " hidden") + " />";
  }
  // 백엔드가 hand_edited_fields(손으로 고친 칸 이름 목록)를 내려 줄 때만 보인다.
  var FIELD_NAMES = { title: "제목", summary: "내용", expires_at: "종료 시각", daily_recurring: "진행 방식", category: "분류", food: "식사·간식 제공", food_note: "식사·간식 메모" };
  function fieldName(f) { return FIELD_NAMES[f] || f; }
  function handEdited(m) { return Array.isArray(m.hand_edited_fields) ? m.hand_edited_fields : []; }
  // 관리자가 종료 처리한 행사 — 종료 시각(expires_at)을 손으로 당겨 둔 끝난 행사.
  function endedByAdmin(m) { return m.ended === true && handEdited(m).indexOf("expires_at") >= 0; }
  function endNote(m) { return endedByAdmin(m) ? [["neutral", "종료 처리됨"]] : []; }
  function editedNote(m) {
    var fields = handEdited(m).filter(function (f) { return f !== "expires_at"; });
    return fields.length ? [["done", "손으로 고침", "손으로 고친 칸: " + fields.map(fieldName).join(", ")]] : [];
  }
  function labelsHtml(flags) {
    if (!flags.length) return '<span class="muted">—</span>';
    return '<div class="labels">' + flags.map(function (f) { return '<span class="label label--' + f[0] + '"' + (f[2] ? ' title="' + esc(f[2]) + '"' : "") + ">" + esc(f[1]) + "</span>"; }).join("") + "</div>";
  }

  /* ---------- 제보 묶기 ---------- */
  var KIND_LABEL = { ended: "종료", moved: "장소변경", wrong: "정보오류" };
  function reportGroups() {
    var byId = {};
    S.markers.forEach(function (m) { byId[m.id] = m; });
    var map = new Map();
    S.reports.forEach(function (r) {
      if (!map.has(r.marker_id)) map.set(r.marker_id, { markerId: r.marker_id, marker: byId[r.marker_id] || null, title: r.title, items: [] });
      map.get(r.marker_id).items.push(r);
    });
    return Array.from(map.values());
  }
  function subsToHandle() { return S.submissions.filter(function (s) { return s.status !== "done"; }); }
  function inboxCounts() {
    return { field: reportGroups().length, event: subsToHandle().length, issue: S.feedback.length };
  }

  /* ---------- 불러오기 ---------- */
  var loading = false;
  async function loadAll(quiet) {
    if (loading) return;
    loading = true;
    if (!quiet) view.innerHTML = '<p class="empty">불러오는 중…</p>';
    try {
      var r = await Promise.all([
        api("/admin/markers"), api("/admin/reports"), api("/admin/feedback"), api("/admin/submissions"),
        api("/admin/survey/sus"), api("/admin/hourly-visits"), api("/admin/special-period"), api("/admin/visit-sources"),
      ]);
      S.markers = r[0]; S.reports = r[1]; S.feedback = r[2]; S.submissions = r[3]; S.sus = r[4]; S.hours = r[5].hours || []; S.special = r[6]; S.sources = r[7].sources || [];
      S.refByClient = {};
      (r[7].by_client || []).forEach(function (row) { S.refByClient[row.client_hash] = row.ref; });
      var k = kstNow();
      $("loadedAt").textContent = String(k.getUTCHours()).padStart(2, "0") + ":" + String(k.getUTCMinutes()).padStart(2, "0") + "에 불러옴";
      // 지워진 행사는 선택에서도 뺀다
      var alive = {};
      S.markers.forEach(function (m) { if (U.evSelected[m.id]) alive[m.id] = true; });
      U.evSelected = alive;
      render();
      loadActiveUsers();
      return true;
    } catch (e) {
      if (e.message !== "unauthorized") {
        view.innerHTML = '<div class="card empty"><p class="t-heading">불러오지 못했어요</p><p style="margin:8px 0 16px">연결 상태를 확인하고 다시 시도해 주세요.</p><button class="btn btn--primary" data-act="reload">다시 시도</button></div>';
      }
      return false;
    } finally {
      loading = false;
    }
  }
  async function loadActiveUsers() {
    try {
      var res = await fetch("/admin/active-users", { headers: authHeaders() });
      if (!res.ok) return;
      var n = (await res.json()).count;
      $("activeUsers").textContent = n;
      if ($("statActive")) $("statActive").textContent = n;
    } catch (e) { /* 다음 주기에 다시 */ }
  }
  setInterval(function () { if (localStorage.getItem(LS_KEY) && !$("app").hidden) loadActiveUsers(); }, 20000);
  var refreshingSubmissions = false;
  var submissionsRefreshFailed = false;
  async function refreshEventSubmissions() {
    if (refreshingSubmissions || loading || !localStorage.getItem(LS_KEY) || $("app").hidden || document.hidden ||
        U.route !== "inbox" || U.inboxTab !== "event") return;
    refreshingSubmissions = true;
    try {
      var submissions = await api("/admin/submissions");
      if (loading || $("app").hidden || document.hidden || U.route !== "inbox" || U.inboxTab !== "event") return;
      if (JSON.stringify(submissions) !== JSON.stringify(S.submissions)) {
        S.submissions = submissions;
        render();
      }
      submissionsRefreshFailed = false;
    } catch (e) {
      if (e.message !== "unauthorized" && !submissionsRefreshFailed) {
        console.error("행사 제보 목록 자동 갱신 실패:", e);
        toast("행사 제보를 자동으로 불러오지 못했어요.", true);
      }
      submissionsRefreshFailed = true;
    } finally {
      refreshingSubmissions = false;
    }
  }
  setInterval(refreshEventSubmissions, 10000);

  /* ---------- 화면 전환 ---------- */
  function showGate(error) {
    localStorage.removeItem(LS_KEY);
    $("app").hidden = true;
    $("gate").hidden = false;
    $("secret").value = "";
    $("gateError").textContent = error || "";
    $("gateError").hidden = !error;
    $("secret").focus();
  }
  function showApp() {
    $("gate").hidden = true;
    $("app").hidden = false;
    readRoute();
    loadAll();
  }
  function readRoute() {
    var parts = (location.hash || "#/overview").replace(/^#\/?/, "").split("/");
    var route = ["overview", "events", "inbox", "survey", "settings", "create", "zone"].indexOf(parts[0]) >= 0 ? parts[0] : "overview";
    if ((route === "create" || route === "zone") && !CAN.create) route = "events";
    U.route = route; U.crArg = parts.slice(1);
    if (route === "inbox" && ["field", "event", "issue"].indexOf(parts[1]) >= 0) U.inboxTab = parts[1];
  }
  window.addEventListener("hashchange", function () { readRoute(); render(); window.scrollTo(0, 0); });

  function render() {
    var navRoute = U.route === "zone" || (U.route === "create" && U.crArg[0] !== "sub") ? "events" : U.route === "create" ? "inbox" : U.route;
    document.querySelectorAll(".nav-item").forEach(function (a) {
      if (a.dataset.route === navRoute) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    var c = inboxCounts(), total = c.field + c.event + c.issue;
    $("navInboxCount").textContent = total;
    $("navInboxCount").hidden = !total;
    $("navInboxCount").parentNode.dataset.tip = "제보함" + (total ? " · " + total : "");
    if (U.route === "create" || U.route === "zone") { renderCreator(); return; }
    if (CR) closeCreator();
    ({ overview: renderOverview, events: renderEvents, inbox: renderInbox, survey: renderSurvey, settings: renderSettings })[U.route]();
  }
  function titleHtml(title, sub, right) {
    return '<div class="page-title"><div><h1 class="t-display">' + esc(title) + '</h1><p class="muted">' + esc(sub) + "</p></div>" + (right || "") + "</div>";
  }

  /* ---------- 01 현황 ---------- */
  function renderOverview() {
    var upcoming = S.markers.filter(function (m) { return !isPast(m); });
    var today = kstDateStr(kstNow());
    var weekEnd = kstDateStr(new Date(kstNow().getTime() + 6 * 86400000));
    var thisWeek = upcoming.filter(function (m) { return m.date_start <= weekEnd && (m.date_end || m.date_start) >= today; }).length;
    var c = inboxCounts();
    var noGeo = upcoming.filter(function (m) { return m.lat == null || m.lng == null; }).length;
    var badTitle = upcoming.filter(function (m) { return TITLE_SUSPECT.test(m.title || ""); }).length;
    var fix = upcoming.filter(needsFix).length;
    var stat = function (k, v, unit, sub) {
      return '<div class="stat"><span class="t-caption muted">' + k + '</span><span class="stat-value"><span class="t-display">' + v + "</span><span>" + unit + '</span></span><span class="t-caption muted">' + sub + "</span></div>";
    };
    var html = titleHtml("현황", "지금 처리할 일과 방문 상황");
    html += '<div class="stats">' +
      stat("지금 접속", '<span id="statActive">' + esc($("activeUsers").textContent) + "</span>", "명", "최근 90초 기준") +
      stat("지도에 떠 있는 행사", upcoming.length, "건", "오늘부터 7일 안 " + thisWeek + "건") +
      stat("처리할 제보", c.field + c.event + c.issue, "건", "현장 " + c.field + " · 행사 " + c.event + " · 오류 " + c.issue) +
      stat("손볼 행사", fix, "건", "좌표 없음 " + noGeo + " · 제목 확인 " + badTitle) + "</div>";

    // 방문자: 기록이 있는 가장 최근 날짜의 0~23시
    var lastDay = S.hours.length ? S.hours[S.hours.length - 1].hour_bucket.slice(0, 10) : null;
    var byHour = {}, sum = 0, max = 0;
    S.hours.forEach(function (h) { if (h.hour_bucket.slice(0, 10) === lastDay) { byHour[Number(h.hour_bucket.slice(11, 13))] = h.n; sum += h.n; max = Math.max(max, h.n); } });
    var nowHour = kstNow().getUTCHours();
    var bars = "";
    for (var h = 0; h < 24; h++) {
      var n = byHour[h] || 0, isNow = lastDay === today && h === nowHour, future = lastDay === today && h > nowHour;
      bars += '<div class="bar' + (isNow ? " bar--now" : "") + (n === 0 ? " bar--empty" : "") + '"><b>' + (n && !future ? n : "&nbsp;") + '</b><i style="height:' + (max ? Math.round((n / max) * 150) : 0) + 'px"></i><span>' + h + "</span></div>";
    }
    var chart = '<div class="card"><div class="card-head"><h2 class="t-heading">시간대별 방문자</h2><span class="t-caption muted">' +
      (lastDay ? (lastDay === today ? "오늘" : fmtDate(lastDay)) + " · " + sum + "명" : "기록 없음") + "</span></div>" +
      (lastDay ? '<div class="bars">' + bars + '</div><p class="t-caption muted" style="margin-top:20px">막대 위 숫자는 그 시간에 다녀간 사람 수.' + (lastDay === today ? " 진한 막대가 지금 시간이에요." : "") + "</p>" : '<p class="empty">아직 방문 기록이 없어요.</p>') + "</div>";

    var todos = [];
    reportGroups().forEach(function (g) {
      var ended = g.items.filter(function (r) { return r.kind === "ended"; }).length;
      var moved = g.items.filter(function (r) { return r.kind === "moved"; }).length;
      if (ended && !(g.marker && isPast(g.marker))) todos.push(["종료 제보 " + ended + "건 — 끝났는지 확인", g.title || "#" + g.markerId, "#/inbox/field"]);
      else if (moved) todos.push(["장소변경 제보 " + moved + "건", g.title || "#" + g.markerId, "#/inbox/field"]);
    });
    var failed = S.submissions.filter(function (s) { return s.status === "failed"; }).length;
    var pending = S.submissions.filter(function (s) { return s.status === "pending"; }).length;
    if (failed) todos.push(["실패한 행사 제보 " + failed + "건", "원문을 보고 직접 올리거나 지워 주세요", "#/inbox/event"]);
    if (pending) todos.push(["처리를 기다리는 행사 제보 " + pending + "건", "노트북이 켜져 있으면 10초마다 확인하고, 오프라인이면 매시 처리돼요", "#/inbox/event"]);
    if (noGeo) todos.push(["좌표 없는 행사 " + noGeo + "건", "지도에 안 보이는 상태예요", "#/events"]);
    if (S.feedback.length) todos.push(["오류 제보 " + S.feedback.length + "건", "가장 오래된 것: " + fmtAgo(S.feedback[S.feedback.length - 1].created_at), "#/inbox/issue"]);
    var todoHtml = '<div class="card"><h2 class="t-heading" style="margin-bottom:8px">지금 처리할 일</h2>' +
      (todos.length ? todos.map(function (t) {
        return '<a class="todo" href="' + t[2] + '"' + (t[2] === "#/events" ? ' data-act="fix-only"' : "") + '><div><p class="t-body-med">' + esc(t[0]) + '</p><p class="t-caption muted todo-sub">' + esc(t[1]) + '</p></div><span class="t-title muted">›</span></a>';
      }).join("") : '<p class="empty">지금 처리할 일이 없어요.</p>') + "</div>";
    var sources = S.sources.slice().sort(function (a, b) { return b.visitors - a.visitors; });
    var sourcesTotal = sources.reduce(function (sum, s) { return sum + s.visitors; }, 0);
    var sourcesHtml = '<div class="card"><div class="card-head"><h2 class="t-heading">유입 경로</h2><span class="t-caption muted">' +
      (sourcesTotal ? "총 " + sourcesTotal + "명(?ref= 있는 방문만)" : "") + "</span></div>" +
      (sources.length
        ? '<div class="report-rows" style="padding-top:0;border-top:none">' + sources.map(function (s) {
            return '<div class="report-row"><span><b>' + esc(REF_LABEL[s.ref] || s.ref) + '</b><span class="muted">' +
              s.visitors + "명 · 재방문 " + s.returning + "</span></span>" +
              '<button type="button" class="link danger" data-act="source-delete" data-v="' + esc(s.ref) + '" title="테스트 데이터 정리용">지우기</button></div>';
          }).join("") + "</div>"
        : '<p class="empty">아직 ?ref= 방문 기록이 없어요.</p>') + "</div>";
    view.innerHTML = html + '<div class="columns">' + chart + todoHtml + "</div>" + sourcesHtml;
  }

  /* ---------- 02 행사 ---------- */
  function filteredEvents() {
    var q = U.evSearch.trim().toLowerCase();
    var list = S.markers.filter(function (m) {
      if (U.evPeriod === "upcoming" && isPast(m)) return false;
      if (U.evPeriod === "past" && !isPast(m)) return false;
      if (U.evFixOnly && !needsFix(m)) return false;
      if (U.evFoodOnly && foodOn() && !m.food) return false;
      if (q && ((m.title || "") + " " + place(m)).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    // 구간은 점마다 줄이 있지만 목록에는 한 줄로 — 첫 점 줄에 구간 전체(zone)를 붙인다.
    var zones = zoneGroups(), seen = {};
    list = list.filter(function (m) {
      if (!m.zone_id || !zones[m.zone_id]) return true;
      if (seen[m.zone_id]) return false;
      seen[m.zone_id] = true; return true;
    }).map(function (m) { return m.zone_id && zones[m.zone_id] ? Object.assign({}, zones[m.zone_id][0], { _zone: zones[m.zone_id] }) : m; });
    var key = function (m) { return m.date_start + " " + (m.time_start || "99:99"); };
    list.sort(function (a, b) { return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0; });
    if (U.evPeriod === "past") list.reverse();
    return list;
  }
  function renderEvents() {
    var up = S.markers.filter(function (m) { return !isPast(m); }).length;
    var seg = function (key, text) { return '<button type="button" data-act="period" data-v="' + key + '" aria-pressed="' + (U.evPeriod === key) + '">' + text + "</button>"; };
    view.innerHTML = titleHtml("행사", "자동으로 올라온 행사를 한꺼번에 확인하고 정리해요", CAN.create ? '<a class="btn btn--primary" href="#/create">+ 직접 등록</a>' : "") +
      '<div class="toolbar"><input id="evSearch" class="input" type="search" placeholder="제목·장소 검색" aria-label="제목·장소 검색" value="' + esc(U.evSearch) + '" />' +
      '<div class="segment segment--sm">' + seg("upcoming", "다가오는 행사 " + up) + seg("past", "지난 행사 " + (S.markers.length - up)) + seg("all", "전체 " + S.markers.length) + "</div>" +
      '<label class="toggle"><input id="evFixOnly" class="check" type="checkbox"' + (U.evFixOnly ? " checked" : "") + " />손볼 것만 <span id=\"evFixCount\"></span></label>" +
      (foodOn() ? '<label class="toggle"><input id="evFoodOnly" class="check" type="checkbox"' + (U.evFoodOnly ? " checked" : "") + " />식사·간식만 <span id=\"evFoodCount\"></span></label>" : "") + "</div>" +
      '<div id="evBody"></div>';
    $("evSearch").addEventListener("input", function (e) { U.evSearch = e.target.value; U.evPage = 1; updateEvents(); });
    $("evFixOnly").addEventListener("change", function (e) { U.evFixOnly = e.target.checked; U.evPage = 1; updateEvents(); });
    if ($("evFoodOnly")) $("evFoodOnly").addEventListener("change", function (e) { U.evFoodOnly = e.target.checked; U.evPage = 1; updateEvents(); });
    updateEvents();
  }
  // 검색창의 커서를 잃지 않도록 표 부분만 다시 그린다.
  function updateEvents() {
    var list = filteredEvents();
    var pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    U.evPage = Math.min(U.evPage, pages);
    var start = (U.evPage - 1) * PAGE_SIZE, rows = list.slice(start, start + PAGE_SIZE);
    var selectedIds = Object.keys(U.evSelected);
    var periodList = S.markers.filter(function (m) { return U.evPeriod === "all" || (U.evPeriod === "past") === isPast(m); });
    $("evFixCount").textContent = periodList.filter(needsFix).length;
    if ($("evFoodCount")) $("evFoodCount").textContent = periodList.filter(function (m) { return !!m.food; }).length;

    var html = "";
    if (selectedIds.length) {
      html += '<div class="bulk"><span class="t-body-med">' + selectedIds.length + '건 선택됨</span><div class="bulk-actions"><button class="btn btn--ghost" data-act="ev-clear">선택 해제</button><button class="btn btn--danger" data-act="ev-delete-selected">선택한 행사 삭제</button></div></div>';
    }
    if (!rows.length) {
      html += '<div class="card empty">' + (S.markers.length ? "조건에 맞는 행사가 없어요." : "등록된 행사가 없어요.") + "</div>";
    } else {
      var allOn = rows.every(function (m) { return (m._zone || [m]).every(function (x) { return U.evSelected[x.id]; }); });
      html += '<div class="table-card"><table><thead><tr><th style="width:38px"><input class="check" type="checkbox" data-act="ev-all" aria-label="이 쪽 모두 선택"' + (allOn ? " checked" : "") + " /></th><th>제목</th><th>일시</th><th>장소</th><th>상태</th><th>출처</th><th></th></tr></thead><tbody>" +
        rows.map(function (m) {
          if (m._zone) return zoneRowHtml(m);
          var on = !!U.evSelected[m.id];
          return '<tr class="' + (on ? "selected" : "") + '"><td><input class="check" type="checkbox" data-act="ev-select" data-id="' + m.id + '" aria-label="선택"' + (on ? " checked" : "") + " /></td>" +
            "<td>" + titleCellHtml(m) + "</td>" +
            '<td class="nowrap">' + esc(fmtWhen(m)) + "</td>" +
            "<td>" + (place(m) ? esc(place(m)) : '<span class="muted">장소 없음</span>') + "</td>" +
            "<td>" + labelsHtml(foodLabels(m).concat(markerFlags(m)).concat(endNote(m)).concat(editedNote(m))) + "</td>" +
            '<td class="nowrap">' + sourceCellHtml(m) + "</td>" +
            '<td><div class="cell-actions">' + (String(U.evEditing) === String(m.id)
              ? '<button class="link" data-act="ev-title-save">저장</button><button class="link muted" data-act="ev-title-cancel">취소</button>'
              : (CAN.edit ? '<button class="link" data-act="ev-edit" data-id="' + m.id + '">수정</button>' : "") +
                '<button class="link danger" data-act="ev-delete" data-id="' + m.id + '">삭제</button>') + "</div></td></tr>" +
            rawRowHtml(m);
        }).join("") + "</tbody></table></div>";
      var pager = "";
      if (pages > 1) {
        pager = '<div class="pagination"><button data-act="ev-page" data-v="' + (U.evPage - 1) + '"' + (U.evPage === 1 ? " disabled" : "") + ' aria-label="이전 쪽">‹</button>';
        for (var p = 1; p <= pages; p++) pager += '<button data-act="ev-page" data-v="' + p + '"' + (p === U.evPage ? ' aria-current="page"' : "") + ">" + p + "</button>";
        pager += '<button data-act="ev-page" data-v="' + (U.evPage + 1) + '"' + (U.evPage === pages ? " disabled" : "") + ' aria-label="다음 쪽">›</button></div>';
      }
      html += '<div class="table-footer"><span class="t-caption muted">' + list.length + "건 중 " + (start + 1) + "–" + (start + rows.length) + "</span>" + pager + "</div>";
    }
    $("evBody").innerHTML = html;
    var editInput = $("evTitleInput");
    if (editInput) { editInput.focus(); editInput.setSelectionRange(editInput.value.length, editInput.value.length); }
  }
  // 제목 칸 — 고칠 수 있으면 제목을 누르는 것으로 바로 고치기를 연다(Figma 285:2).
  function titleCellHtml(m) {
    if (String(U.evEditing) === String(m.id)) {
      return '<form class="title-edit" data-form="ev-title"><input id="evTitleInput" class="input" maxlength="' + TITLE_MAX + '" aria-label="제목" value="' + esc(U.evDraft) + '" />' +
        '<span class="t-caption muted">지금 제목: ' + esc(m.title) + " · Enter로 저장, Esc로 취소</span></form>";
    }
    if (!CAN.edit) return '<span class="cell-title">' + esc(m.title) + "</span>";
    return '<button class="cell-title title-btn" data-act="ev-title" data-id="' + m.id + '" title="눌러서 제목 고치기">' + esc(m.title) + "</button>";
  }
  // 행사 탭의 구간 한 줄 — 선 모양 미리보기 + 공사/통제 딱지 + 제목 + 어디서 어디까지 + 기간(Figma 359:576 정할 것 1).
  function zoneRowHtml(m) {
    var rows = m._zone, ids = rows.map(function (x) { return x.id; }), on = ids.every(function (x) { return U.evSelected[x]; });
    return '<tr class="' + (on ? "selected" : "") + '"><td><input class="check" type="checkbox" data-act="ev-select" data-id="' + ids.join(",") + '" aria-label="선택"' + (on ? " checked" : "") + " /></td>" +
      '<td><div class="zone-row-title">' + zoneThumbSvg(rows) + '<div class="zone-row-text"><a class="cell-title title-btn" href="#/zone/' + encodeURIComponent(m.zone_id) + '"><span class="zone-tag">' + esc(m.category || "구간") + "</span>" + esc(m.title) + "</a>" +
      '<span class="zone-route">' + esc(zoneRoute(rows)) + "</span></div></div></td>" +
      '<td class="nowrap">' + esc(fmtWhen(m)) + "</td>" +
      '<td><span class="muted">구간</span></td>' +
      "<td>" + labelsHtml(foodLabels(m).concat(markerFlags(m)).concat(endNote(m))) + "</td>" +
      '<td class="nowrap"><span class="muted">직접 등록</span></td>' +
      '<td><div class="cell-actions"><a class="link" href="#/zone/' + encodeURIComponent(m.zone_id) + '">수정</a>' +
      '<button class="link danger" data-act="zone-delete" data-v="' + esc(m.zone_id) + '">삭제</button></div></td></tr>';
  }
  function markerById(id) { return S.markers.filter(function (x) { return String(x.id) === String(id); })[0]; }
  // 고친 값을 서버에 보내고, 돌려받은 행사로 목록의 그 줄만 바꾼다.
  async function patchMarker(id, body, doneMessage) {
    try {
      var updated = await api("/admin/markers/" + id, { method: "PATCH", body: body });
      var m = markerById(id);
      if (m && updated && updated.id != null) Object.assign(m, updated); else await loadAll(true);
      toast(doneMessage);
      return true;
    } catch (e) {
      if (e.message !== "unauthorized") toast("고치지 못했어요. 잠시 뒤 다시 해 주세요.", true);
      return false;
    }
  }
  async function saveTitle() {
    var id = U.evEditing, m = markerById(id);
    var title = U.evDraft.trim();
    if (!m) { U.evEditing = null; updateEvents(); return; }
    if (!title) { toast("제목을 입력해 주세요.", true); return; }
    if (title === m.title) { U.evEditing = null; updateEvents(); return; }
    if (await patchMarker(id, { title: title }, "제목을 고쳤어요.")) U.evEditing = null;
    updateEvents();
  }

  /* ---------- 03 행사 수정 창 ---------- */
  // 지금은 제목과 내용만 고친다. 날짜·시간·장소는 읽기만(장소는 좌표를 다시 잡아야 해서 뒤로 미룸).
  function openDrawer(id) {
    var m = markerById(id);
    if (!m) return;
    U.drawerId = id; U.evEditing = null;
    $("drawer").innerHTML =
      '<div class="drawer' + (m.raw_text && rawPaneOpen() ? " drawer--wide" : "") + '" role="dialog" aria-modal="true" aria-labelledby="drawerTitle">' + rawPaneHtml(m) +
      '<form id="drawerForm" class="drawer-form">' +
      '<div class="drawer-head"><h2 id="drawerTitle" class="t-title">행사 수정</h2><div class="drawer-head-actions">' +
      (m.raw_text ? '<button type="button" class="link" data-act="raw-show"' + (rawPaneOpen() ? " hidden" : "") + '>원문 보기</button>' : "") +
      '<button type="button" class="drawer-close" data-act="drawer-close" aria-label="닫기">✕</button></div></div>' +
      '<div class="drawer-body">' +
      '<div class="field">' + fieldHead(m, "title", "edTitle") + '<input id="edTitle" class="input" maxlength="' + TITLE_MAX + '" value="' + esc(m.title) + '" /></div>' +
      '<div class="field">' + fieldHead(m, "summary", "edSummary") + '<textarea id="edSummary" class="input input--area" maxlength="' + SUMMARY_MAX + '" placeholder="사용자 화면의 행사 상세에 보이는 글">' + esc(m.summary || "") + "</textarea>" +
      (CAN.bold ? '<div class="area-tools"><button type="button" class="btn btn--small" data-act="ev-bold" title="선택한 글자를 굵게 (Ctrl+B)"><b>굵게</b></button>' +
        (CAN.rich ? '<button type="button" class="btn btn--small tool-green" data-act="ev-green" title="선택한 글자를 초록으로">초록</button>' +
          '<button type="button" class="btn btn--small" data-act="ev-link" title="선택한 글자에 링크 걸기">링크</button>' +
          '<button type="button" class="btn btn--small" data-act="ev-list" title="이 줄을 목록으로">• 목록</button>' +
          '<button type="button" class="btn btn--small" data-act="ev-heading" title="이 줄을 작은 제목으로">제목</button>' : "") +
        '</div><p class="t-caption muted">' + (CAN.rich ? "굵게·초록·링크는 글자를 선택하고, 목록·제목은 그 줄에 커서를 두고 누르세요. 한 번 더 누르면 풀려요." : "굵게 할 글자를 선택하고 누르세요. 한 번 더 누르면 풀려요.") + "</p>" +
        '<div class="preview"><span class="t-caption muted">사용자 화면에 보이는 모습</span><div id="edPreview" class="preview-body">' + summaryPreviewHtml(m.summary || "") + "</div></div>" : "") + "</div>" +
      '<div class="field">' + fieldHead(m, "category", "edCat") + '<div id="edCat">' + catPickerHtml(m.category || "", "ed-cat") + "</div></div>" +
      (foodOn() ? '<div class="field">' + fieldHead(m, "food", "edFood") + (foodNeedsCheck(m) ? '<p class="food-check"><span class="label label--wait">확인 필요</span><span class="t-caption muted">자동으로 읽은 값이에요.</span><button type="button" class="link" data-act="ed-food-ok" data-id="' + m.id + '">맞아요</button></p>' : "") +
        '<div id="edFood">' + foodPickerHtml(m.food, m.food_note, "ed-food", "edFoodNote") + "</div></div>" : "") +
      '<div class="drawer-info">' + endRowHtml(m) + '<div><span class="t-caption muted">일시</span><span>' + esc(fmtWhen(m)) + "</span></div>" + runModeHtml(m) +
      '<div><span class="t-caption muted">장소</span><span>' + (place(m) ? esc(place(m)) : "장소 없음") + "</span></div>" +
      (isWebLink(m.source_url) ? '<div><span class="t-caption muted">원문</span><a class="link" href="' + esc(m.source_url) + '" target="_blank" rel="noopener noreferrer">원문 열기 ↗</a></div>' : "") +
      '<p class="t-caption muted">날짜·시간·장소는 아직 여기서 고칠 수 없어요.</p></div>' +
      "</div>" +
      '<div class="drawer-foot"><button type="button" class="btn btn--danger" data-act="ev-delete" data-id="' + m.id + '">이 행사 삭제</button>' +
      '<div class="buttons"><button type="button" class="btn" data-act="drawer-close">취소</button><button type="submit" class="btn btn--primary">저장</button></div></div>' +
      "</form></div>";
    $("drawer").hidden = false;
    $("edTitle").focus();
  }
  // 사용자 화면(MarkerDetailSheet의 SummaryRow)과 같은 규칙으로 내용을 그린다. 두 화면의 결과가 같아야 한다.
  // 줄 안: **굵게**, ==초록==, [글자](http 주소). 서로 안에 넣을 수 있다(예: **[신청](주소)**).
  // 줄 머리: "## 제목"은 작은 제목, "- 항목"은 목록. 두 줄 이상이면 "HH:MM 글"은 시간 칸을 나누고
  //          "["로 시작하는 줄은 들여쓴다(줄 머리가 링크면 예외).
  // rich가 꺼져 있으면 굵게만 통한다(초록·링크·목록·제목은 글자 그대로) — CAN.rich를 켜기 전의 사용자 화면과 같게.
  function inlineHtml(text, rich) {
    var re = rich ? /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\*\*(.+?)\*\*|==([^=\s](?:[^=]*[^=\s])?)==/g : /\*\*(.+?)\*\*/g;
    var out = "", last = 0, m;
    while ((m = re.exec(text)) !== null) {
      out += esc(text.slice(last, m.index));
      if (!rich) out += "<strong>" + esc(m[1]) + "</strong>";
      else if (m[3] != null) out += "<strong>" + inlineHtml(m[3], rich) + "</strong>";
      else if (m[1] != null) out += '<a class="pv-link" href="' + esc(m[2]) + '" target="_blank" rel="noopener noreferrer">' + inlineHtml(m[1], rich) + "</a>";
      else out += '<span class="pv-green">' + inlineHtml(m[4], rich) + "</span>";
      last = re.lastIndex;
    }
    return out + esc(text.slice(last));
  }
  function summaryPreviewHtml(text) {
    text = String(text || "").trim();
    if (!text) return '<span class="muted">내용 없음</span>';
    var rich = CAN.rich, lines = text.split("\n"), structured = lines.length > 1;
    return lines.map(function (line) {
      if (line === "") return '<div class="pv-gap"></div>';
      if (rich && line.slice(0, 3) === "## " && line.slice(3).trim()) return '<div class="pv-line pv-h">' + inlineHtml(line.slice(3).trim(), rich) + "</div>";
      if (rich && line.slice(0, 2) === "- " && line.slice(2).trim()) return '<div class="pv-line pv-li"><span class="pv-dot">•</span><span>' + inlineHtml(line.slice(2).trim(), rich) + "</span></div>";
      var t = structured && line.match(/^(\d{2}:\d{2})\s(.+)$/);
      if (t) return '<div class="pv-line pv-line--time"><span class="pv-time">' + esc(t[1]) + "</span><span>" + inlineHtml(t[2], rich) + "</span></div>";
      if (structured && line.charAt(0) === "[" && !(rich && /^\[[^\]\n]+\]\(https?:\/\//.test(line))) return '<div class="pv-line pv-line--item">' + inlineHtml(line, rich) + "</div>";
      return '<div class="pv-line">' + inlineHtml(line, rich) + "</div>";
    }).join("");
  }
  // ----- 내용 칸 편집 도구 -----
  // 칸의 a~b를 out으로 바꾸고 selA~selB를 선택한다. 길이 제한을 넘으면 바꾸지 않는다.
  function replaceRange(ta, a, b, out, selA, selB) {
    var v = ta.value;
    if (v.length - (b - a) + out.length > SUMMARY_MAX) { toast("내용이 너무 길어요. " + SUMMARY_MAX + "자까지 쓸 수 있어요.", true); return; }
    ta.value = v.slice(0, a) + out + v.slice(b);
    ta.focus(); ta.setSelectionRange(selA, selB);
    updatePreview();
  }
  // 선택한 글자를 표시(** 또는 ==)로 감싸거나 푼다. 한 줄 안에서만 통하므로 여러 줄을 고르면 줄마다 감싼다.
  function toggleWrap(mark, name) {
    var ta = $("edSummary");
    if (!ta) return;
    var v = ta.value, a = ta.selectionStart, b = ta.selectionEnd, n = mark.length;
    if (a === b) { toast(name + " 할 글자를 먼저 선택해 주세요.", true); ta.focus(); return; }
    // 선택 바깥에 바로 표시가 붙어 있으면 그것까지 포함해서 본다(표시 안쪽만 골랐을 때 풀리게).
    if (v.slice(a - n, a) === mark && v.slice(b, b + n) === mark) { a -= n; b += n; }
    var sel = v.slice(a, b);
    function split3(seg) { var m = seg.match(/^(\s*)([\s\S]*?)(\s*)$/); return [m[1], m[2], m[3]]; }
    function isOn(core) { return core.length > 2 * n && core.slice(0, n) === mark && core.slice(-n) === mark && core.slice(n, -n).indexOf(mark) < 0; }
    var segs = sel.split("\n").map(split3);
    // 고른 줄이 모두 이미 표시돼 있으면 풀고, 아니면 모두 표시
    var allOn = segs.filter(function (p) { return p[1]; }).every(function (p) { return isOn(p[1]); });
    var out = segs.map(function (p) {
      if (!p[1]) return p.join("");
      return p[0] + (allOn ? p[1].slice(n, -n) : mark + p[1].split(mark).join("") + mark) + p[2];
    }).join("\n");
    replaceRange(ta, a, b, out, a, a + out.length);
  }
  // 줄 머리 표시("- " 또는 "## ")를 붙이거나 뗀다. 선택이 없으면 커서가 있는 줄에.
  function togglePrefix(prefix) {
    var ta = $("edSummary");
    if (!ta) return;
    var v = ta.value, a = v.lastIndexOf("\n", ta.selectionStart - 1) + 1, b = v.indexOf("\n", ta.selectionEnd);
    if (b < 0) b = v.length;
    var lines = v.slice(a, b).split("\n"), filled = lines.filter(function (l) { return l.trim(); });
    if (!filled.length) { toast("글자가 있는 줄에서 눌러 주세요.", true); ta.focus(); return; }
    var allOn = filled.every(function (l) { return l.slice(0, prefix.length) === prefix; });
    var out = lines.map(function (l) {
      if (!l.trim()) return l;
      if (allOn) return l.slice(prefix.length);
      return prefix + l.replace(/^(- |## )/, "");   // 목록과 제목은 한 줄에 하나만
    }).join("\n");
    replaceRange(ta, a, b, out, a, a + out.length);
  }
  // 링크 틀을 넣는다. 고른 글자가 주소면 주소 자리에, 아니면 글자 자리에 넣고 남은 자리를 선택해 둔다.
  function insertLink() {
    var ta = $("edSummary");
    if (!ta) return;
    var v = ta.value, a = ta.selectionStart, b = ta.selectionEnd, sel = v.slice(a, b);
    if (sel.indexOf("\n") >= 0) { toast("링크는 한 줄 안에서만 걸 수 있어요.", true); ta.focus(); return; }
    var isUrl = /^https?:\/\/\S+$/.test(sel), label = isUrl || !sel ? "링크 글자" : sel, url = isUrl ? sel : "https://";
    var out = "[" + label + "](" + url + ")";
    if (isUrl || !sel) replaceRange(ta, a, b, out, a + 1, a + 1 + label.length);
    else replaceRange(ta, a, b, out, a + label.length + 3, a + label.length + 3 + url.length);
  }
  function updatePreview() { var p = $("edPreview"), ta = $("edSummary"); if (p && ta) p.innerHTML = summaryPreviewHtml(ta.value); }
  // 수정 창의 "상태" 줄 — 종료 처리와 그 되돌리기.
  function endRowHtml(m) {
    var past = isPast(m), byAdmin = endedByAdmin(m);
    return '<div data-end-row><span class="t-caption muted">상태</span><span>' + (byAdmin ? "종료 처리됨" : past ? "끝난 행사" : "진행 예정") + "</span>" +
      (!CAN.end ? "" : byAdmin ? '<button type="button" class="link end-link" data-act="ev-unend" data-id="' + m.id + '">되돌리기</button>'
        : !past ? '<button type="button" class="link end-link" data-act="ev-end" data-id="' + m.id + '">종료 처리</button>' : "") + "</div>";
  }
  function refreshAfterEnd(id) {
    var row = document.querySelector("[data-end-row]"), now = markerById(id);
    if (row && now && String(U.drawerId) === String(id)) row.outerHTML = endRowHtml(now);
    if (U.route === "events") updateEvents(); else render();
  }
  // 관리자 종료 처리 — 사용자 지도에 회색 핀으로 3일 남은 뒤 사라진다.
  async function endEvent(id) {
    var m = markerById(id);
    if (!m) return;
    if (!(await ask("이 행사를 종료 처리할까요?", "사용자 지도에서 회색 핀으로 바뀌고 3일 뒤 사라져요. 쌓인 제보는 그대로 남아요.", "종료 처리", false))) return;
    try {
      var updated = await api("/admin/markers/" + id + "/end", { method: "POST" });
      if (updated && updated.id != null) Object.assign(m, updated); else await loadAll(true);
    } catch (e) {
      if (e.message !== "unauthorized") toast("종료 처리하지 못했어요. 잠시 뒤 다시 해 주세요.", true);
      return;
    }
    refreshAfterEnd(id);
    toast("종료 처리했어요. 지도에 회색 핀으로 3일 남아요.");
  }
  async function unendEvent(id) {
    var m = markerById(id);
    if (!m) return;
    if (!(await ask("종료 처리를 되돌릴까요?", "바로 돌아오지는 않아요. 다음 자동 수집 때 원래 종료 시각이 돌아와 다시 보통 핀으로 보여요.", "되돌리기", false))) return;
    try {
      var updated = await api("/admin/markers/" + id + "/reset-field", { method: "POST", body: { field: "expires_at" } });
      if (updated && updated.id != null) Object.assign(m, updated); else await loadAll(true);
    } catch (e) {
      if (e.message !== "unauthorized") toast("되돌리지 못했어요. 잠시 뒤 다시 해 주세요.", true);
      return;
    }
    refreshAfterEnd(id);
    toast("다음 자동 수집 때 다시 올라와요.");
  }
  // 칸 이름 줄. 손으로 고친 칸이면 "자동 값으로 되돌리기"가 붙는다.
  function fieldHead(m, field, inputId) {
    var edited = handEdited(m).indexOf(field) >= 0;
    return '<div class="field-head" data-field-head="' + field + '"><label class="t-caption" for="' + inputId + '">' + fieldName(field) + "</label>" +
      (edited ? '<span class="field-note"><span class="t-caption muted">손으로 고침</span><button type="button" class="link" data-act="ev-reset-field" data-id="' + m.id + '" data-field="' + field + '">자동 값으로 되돌리기</button></span>' : "") + "</div>";
  }
  // 손으로 고친 칸을 자동 수집에 다시 맡긴다. 값은 바로 바뀌지 않고 다음 자동 수집 때 돌아온다.
  async function resetField(id, field) {
    var m = markerById(id), name = fieldName(field);
    if (!m) return;
    var yes = await ask(name + "을 자동 값으로 되돌릴까요?", "바로 바뀌지는 않아요. 다음 자동 수집 때 자동으로 읽은 " + name + "이 돌아오고, 그 뒤로는 다시 자동으로 바뀌어요.", "되돌리기", false);
    if (!yes) return;
    try {
      var updated = await api("/admin/markers/" + id + "/reset-field", { method: "POST", body: { field: field } });
      if (updated && updated.id != null) Object.assign(m, updated); else await loadAll(true);
    } catch (e) {
      if (e.message !== "unauthorized") toast("되돌리지 못했어요. 잠시 뒤 다시 해 주세요.", true);
      return;
    }
    // 창은 그대로 두고(쓰던 글 유지) 그 칸의 이름 줄만 다시 그린다.
    var head = document.querySelector('[data-field-head="' + field + '"]'), now = markerById(id);
    if (head && now && String(U.drawerId) === String(id)) head.outerHTML = fieldHead(now, field, ({ title: "edTitle", summary: "edSummary", category: "edCat", food: "edFood" })[field] || field);
    if (U.route === "events") updateEvents();
    toast("다음 자동 수집 때 자동 " + name + "으로 돌아와요.");
  }
  // ----- 여러 날 행사의 진행 방식 -----
  // "10/12~10/14 13:30–17:50"을 이어서 진행(첫날 13:30부터 마지막 날 17:50까지 쭉)으로 볼지,
  // 매일 같은 시간에만 진행으로 볼지 관리자가 고른다(daily_recurring). 자동으로 구분하지 않는다(2026-10-14).
  function runModeHtml(m) {
    if (!isMultiDay(m)) return "";
    var hasTime = !!(m.time_start && m.time_end), daily = !!m.daily_recurring;
    var d1 = fmtDate(m.date_start), d2 = fmtDate(m.date_end);
    var opt = function (val, title, desc, on) {
      return '<label class="run-opt"><input type="radio" name="edDaily" value="' + val + '"' + (on ? " checked" : "") + (hasTime ? "" : " disabled") + " />" +
        '<span class="run-text"><span class="run-title">' + title + '</span><span class="t-caption muted">' + esc(desc) + "</span></span></label>";
    };
    return '<div class="run-mode"><span class="t-caption muted">진행</span><div class="run-options" role="radiogroup" aria-label="진행 방식">' +
      opt(0, "이어서 진행", hasTime ? d1 + " " + m.time_start + "부터 " + d2 + " " + m.time_end + "까지 쭉" : "첫날 시작부터 마지막 날 끝까지 쭉", !daily) +
      opt(1, "매일 같은 시간", hasTime ? d1 + " ~ " + d2 + " 매일 " + m.time_start + "–" + m.time_end + "만" : "날마다 같은 시간대에만", daily) +
      (hasTime ? "" : '<p class="t-caption muted">시작·끝 시간이 있어야 고를 수 있어요.</p>') + "</div></div>";
  }
  // ----- 행사 표의 출처 칸 -----
  // 원문 주소가 있으면 링크, 없으면 자동 수집이 읽은 글(raw_text)을 그 줄 아래에 펼친다(한 번에 한 줄).
  function sourceCellHtml(m) {
    if (isWebLink(m.source_url)) return '<a class="link" href="' + esc(m.source_url) + '" target="_blank" rel="noopener noreferrer">원문 열기 ↗</a>';
    if (m.raw_text) {
      var open = String(U.rawRowId) === String(m.id);
      return '<button class="link" data-act="raw-row" data-id="' + m.id + '" aria-expanded="' + open + '">' + (open ? "본문 접기 ▴" : "본문 보기 ▾") + "</button>";
    }
    return '<span class="muted">—</span>';
  }
  function rawRowHtml(m) {
    if (String(U.rawRowId) !== String(m.id) || !m.raw_text || isWebLink(m.source_url)) return "";
    return '<tr class="raw-row"><td colspan="7"><div class="raw-inline"><div class="raw-inline-head"><span class="t-caption muted">원문 본문 · 자동 수집이 읽은 글 그대로</span>' +
      '<span class="raw-actions"><button class="link" data-act="raw-copy" data-v="rawInline">복사</button><button class="link" data-act="raw-row" data-id="' + m.id + '">접기 ▴</button></span></div>' +
      '<div class="raw-inline-body" id="rawInline" tabindex="0">' + esc(m.raw_text) + "</div></div></td></tr>";
  }
  // ----- 수정 창 왼쪽의 원문 -----
  // 자동 수집이 읽은 글(raw_text)을 옆에 띄워 두고 제목·내용을 대조하며 고친다. 관리자 응답에만 있는 값.
  var RAW_KEY = "mapit_admin_raw_pane";
  function rawPaneOpen() { try { return localStorage.getItem(RAW_KEY) !== "0"; } catch (e) { return true; } }
  function rawPaneHtml(m) {
    if (!m.raw_text) return "";
    return '<section class="raw-pane" aria-label="원문"' + (rawPaneOpen() ? "" : " hidden") + '>' +
      '<div class="raw-head"><div class="raw-title"><h3 class="t-heading">원문</h3><span class="t-caption muted">자동 수집이 읽은 글 그대로</span></div>' +
      '<div class="raw-actions">' + (isWebLink(m.source_url) ? '<a class="link" href="' + esc(m.source_url) + '" target="_blank" rel="noopener noreferrer">원문 열기 ↗</a>' : "") +
      '<button type="button" class="link" data-act="raw-copy">복사</button><button type="button" class="link muted" data-act="raw-hide">숨기기</button></div></div>' +
      '<div class="raw-body" id="rawBody" tabindex="0">' + esc(m.raw_text) + "</div></section>";
  }
  function setRawPane(open) {
    try { localStorage.setItem(RAW_KEY, open ? "1" : "0"); } catch (e) {}
    var pane = document.querySelector(".raw-pane"), drawer = document.querySelector(".drawer"), show = document.querySelector('[data-act="raw-show"]');
    if (pane) pane.hidden = !open;
    if (drawer) drawer.classList.toggle("drawer--wide", !!(open && pane));
    if (show) show.hidden = open;
  }
  async function copyRaw(elId) {
    var body = $(elId || "rawBody");
    if (!body) return;
    try { await navigator.clipboard.writeText(body.textContent); toast("원문을 복사했어요."); }
    catch (e) {
      var r = document.createRange(); r.selectNodeContents(body); var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      toast("원문을 선택했어요. Ctrl+C로 복사해 주세요.");
    }
  }
  function closeDrawer() { U.drawerId = null; $("drawer").hidden = true; $("drawer").innerHTML = ""; }
  async function saveDrawer() {
    var id = U.drawerId, m = markerById(id);
    if (!m) { closeDrawer(); return; }
    var title = $("edTitle").value.trim(), summary = $("edSummary").value.trim();
    if (!title) { toast("제목을 입력해 주세요.", true); $("edTitle").focus(); return; }
    var body = {};
    if (title !== m.title) body.title = title;
    if (summary !== (m.summary || "")) body.summary = summary || null;
    var run = document.querySelector('input[name="edDaily"]:checked');
    if (run && !run.disabled && (run.value === "1") !== !!m.daily_recurring) body.daily_recurring = run.value === "1";
    var catBtn = document.querySelector('#edCat [aria-pressed="true"]'), cat = catBtn ? catBtn.dataset.v : null;
    // 옛 분류(바뀌기 전 값)가 남아 있는 줄은 고르지 않았으면 건드리지 않는다 — null로 지워지지 않게.
    var curCat = CATEGORIES.indexOf(m.category) >= 0 ? m.category : null;
    if (cat !== curCat) body.category = cat;
    if (foodOn() && $("edFood")) {
      var fb = document.querySelector('#edFood [aria-pressed="true"]'), food = fb && fb.dataset.v ? fb.dataset.v : null;
      var note = food ? $("edFoodNote").value.trim() || null : null;
      if (food !== (m.food || null)) body.food = food;
      if (note !== (m.food_note || null)) body.food_note = note;
    }
    if (!Object.keys(body).length) { closeDrawer(); return; }
    if (await patchMarker(id, body, "행사를 고쳤어요.")) { closeDrawer(); if (U.route === "events") updateEvents(); else render(); }
  }
  async function deleteEvents(ids) {
    var one = ids.length === 1;
    var m = S.markers.filter(function (x) { return String(x.id) === String(ids[0]); })[0];
    var ok = await ask(one ? "이 행사를 삭제할까요?" : ids.length + "건을 삭제할까요?",
      (one && m ? "“" + m.title + "” — " : "") + "지도에서 바로 사라지고 되돌릴 수 없어요. 이 행사에 쌓인 제보도 함께 지워져요.", "삭제", true);
    if (!ok) return;
    act(async function () {
      for (var i = 0; i < ids.length; i++) await api("/admin/markers/" + ids[i], { method: "DELETE" });
      ids.forEach(function (id) { delete U.evSelected[id]; });
      if (U.drawerId != null && ids.map(String).indexOf(String(U.drawerId)) >= 0) closeDrawer();
    }, one ? "행사를 삭제했어요." : ids.length + "건을 삭제했어요.");
  }

  /* ---------- 04~06 제보함 ---------- */
  // client_hash 하나가 몇 건이든(현장 제보는 g.items로 풀어서) 유입 채널별로 센다.
  // visit_source에 기록이 없는 client_hash(ref 기능 전 방문·직접 접속)는 "출처 불명".
  function channelCardHtml(items) {
    var counts = {}, total = 0;
    items.forEach(function (ch) {
      var ref = (ch && S.refByClient[ch]) || "unknown";
      counts[ref] = (counts[ref] || 0) + 1;
      total++;
    });
    if (!total) return "";
    var rows = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    return '<div class="card" style="margin-bottom:16px"><div class="card-head"><h2 class="t-heading">유입 채널별</h2>' +
      '<span class="t-caption muted">' + total + "건(client_hash 있는 것만)</span></div>" +
      '<div class="labels">' + rows.map(function (ref) {
        var label = ref === "unknown" ? "출처 불명" : (REF_LABEL[ref] || ref);
        return '<span class="label label--neutral">' + esc(label) + " " + counts[ref] + "</span>";
      }).join("") + "</div></div>";
  }
  function renderInbox() {
    var c = inboxCounts();
    var tab = function (key, text, n) { return '<button type="button" data-act="inbox-tab" data-v="' + key + '" aria-pressed="' + (U.inboxTab === key) + '">' + text + ' <span class="count">' + n + "</span></button>"; };
    var html = titleHtml("제보함", "사용자가 보낸 제보를 확인하고 지도에 반영해요") +
      '<div class="tabs-row"><div class="segment">' + tab("field", "현장 제보", c.field) + tab("event", "행사 제보", c.event) + tab("issue", "오류 제보", c.issue) + "</div>" +
      (U.inboxTab === "event" ? '<span class="t-caption muted">노트북이 켜져 있으면 10초마다 확인하고, 오프라인이면 매시 처리돼요</span>' : "") + "</div>";
    var channelItems = U.inboxTab === "field"
      ? reportGroups().reduce(function (acc, g) { return acc.concat(g.items.map(function (r) { return r.client_hash; })); }, [])
      : U.inboxTab === "event" ? S.submissions.map(function (s) { return s.client_hash; })
      : S.feedback.map(function (f) { return f.client_hash; });
    view.innerHTML = html + channelCardHtml(channelItems) + ({ field: inboxField, event: inboxEvent, issue: inboxIssue })[U.inboxTab]();
  }
  function inboxField() {
    var groups = reportGroups();
    if (!groups.length) return '<div class="card empty">쌓인 현장 제보가 없어요.</div>';
    return '<div class="report-cards">' + groups.map(function (g) {
      var n = function (kind) { return g.items.filter(function (r) { return r.kind === kind; }).length; };
      var labels = [];
      if (n("ended")) labels.push(["wait", "종료 제보 " + n("ended")]);
      if (n("moved")) labels.push(["info", "장소변경 " + n("moved")]);
      if (n("wrong")) labels.push(["neutral", "정보오류 " + n("wrong")]);
      var m = g.marker;
      if (m && isPast(m)) labels.push(["neutral", endedByAdmin(m) ? "종료 처리됨" : "끝난 행사"]);
      var meta = m ? [fmtWhen(m), place(m)].filter(Boolean).join(" · ") : "행사 #" + g.markerId + " — 목록에 없는 행사예요";
      return '<div class="report-card"><div class="report-top"><div class="report-event">' +
        '<div class="report-title"><span class="t-heading">' + esc(g.title || (m && m.title) || "#" + g.markerId) + "</span>" +
        labels.map(function (l) { return '<span class="label label--' + l[0] + '">' + esc(l[1]) + "</span>"; }).join("") + "</div>" +
        '<span class="muted">' + esc(meta) + "</span>" +
        '</div><div class="report-actions"><button class="btn btn--ghost" data-act="resolve" data-id="' + g.markerId + '">제보 지우기</button>' +
        (CAN.end && m && !isPast(m) ? '<button class="btn btn--primary" data-act="ev-end" data-id="' + g.markerId + '">종료 처리</button>' : "") +
        (m ? (CAN.expire ? '<button class="btn btn--primary" data-act="expire" data-id="' + g.markerId + '">지도에서 내리기</button>'
                         : '<button class="btn btn--danger" data-act="ev-delete" data-id="' + g.markerId + '">행사 삭제</button>') : "") +
        '</div></div><div class="report-rows">' + g.items.map(function (r) {
          return '<div class="report-row"><span><b>' + esc(KIND_LABEL[r.kind] || r.kind) + '</b><span class="muted">' + (r.note ? esc(r.note) + " · " : "") + esc(fmtAgo(r.created_at)) + "</span></span>" +
            '<button class="link muted" data-act="report-delete" data-id="' + r.id + '">이 제보만 지우기</button></div>';
        }).join("") + "</div></div>";
    }).join("") + "</div>";
  }
  var SUB_STATUS = { pending: ["wait", "대기 중"], done: ["done", "반영됨"], failed: ["fail", "실패"] };
  // 제보자가 추가로 적은 값 — frontend noticeCheck.js composeSubmission 이 원문 뒤에 붙인 줄
  var EXTRA_MARK = "[제보자 보완 정보]";
  function splitSubmission(text) {
    var i = (text || "").indexOf(EXTRA_MARK);
    if (i < 0) return { body: (text || "").trim(), extra: "" };
    var extra = text.slice(i + EXTRA_MARK.length).split("\n").map(function (l) { return l.replace(/^\s*(?:기간|시간|장소)\s*:\s*/, "").trim(); }).filter(Boolean).join(" · ");
    return { body: text.slice(0, i).trim(), extra: extra };
  }
  function inboxEvent() {
    if (!S.submissions.length) return '<div class="card empty">들어온 행사 제보가 없어요.</div>';
    return '<div class="table-card"><table><thead><tr><th>상태</th><th>공지 글</th><th>처리 결과</th><th>결과 받을 메일</th><th>접수</th><th></th></tr></thead><tbody>' +
      S.submissions.map(function (s) {
        var st = SUB_STATUS[s.status] || ["neutral", s.status];
        var parts = splitSubmission(s.text || s.url || "");
        var lines = parts.body.split("\n").filter(function (l) { return l.trim(); });
        var open = !!U.subOpen[s.id];
        var result = s.status === "pending" ? '<span class="muted">아직 처리 전</span>'
          : s.status === "done" ? "행사로 등록: " + esc(s.result || "")
          : '<span class="danger">' + esc(s.result || "처리하지 못함") + "</span>";
        return '<tr><td><span class="label label--' + st[0] + '">' + st[1] + "</span></td>" +
          '<td><div class="cell-title">' + esc(lines[0] || "(내용 없음)") + "</div>" +
          (open ? '<div class="sub-full" style="margin-top:8px">' + esc(s.text || s.url || "") + "</div>"
                : (lines.length > 1 ? '<div class="muted sub-rest">' + esc(lines.slice(1).join(" ")) + "</div>" : "") +
                  (parts.extra ? '<span class="sub-extra">제보자가 추가: ' + esc(parts.extra) + "</span>" : "")) + "</td>" +
          "<td>" + result + "</td>" +
          "<td>" + (s.email ? esc(s.email) : '<span class="muted">—</span>') + "</td>" +
          '<td class="nowrap muted">' + esc(fmtAgo(s.created_at)) + "</td>" +
          '<td><div class="cell-actions"><button class="link" data-act="sub-toggle" data-id="' + s.id + '">' + (open ? "접기" : "원문 보기") + "</button>" +
          (CAN.create && s.status !== "done" ? '<a class="link" href="#/create/sub/' + s.id + '">직접 등록</a>' : "") +
          (s.status === "done" && s.result ? '<button class="link" data-act="sub-find" data-v="' + esc(s.result.split(",")[0].trim()) + '">행사 보기</button>' : "") +
          '<button class="link danger" data-act="sub-delete" data-id="' + s.id + '">삭제</button></div></td></tr>';
      }).join("") + "</tbody></table></div>";
  }
  function inboxIssue() {
    if (!S.feedback.length) return '<div class="card empty">들어온 오류 제보가 없어요.</div>';
    return '<div class="card" style="padding:0">' + S.feedback.map(function (f) {
      return '<div class="feedback"><div><p class="t-body">' + esc(f.message) + '</p><p class="t-caption muted" style="margin-top:4px">' + esc(fmtAgo(f.created_at)) + "</p></div>" +
        '<div class="feedback-actions"><button class="btn btn--ghost" data-act="fb-find" data-id="' + f.id + '">관련 행사 찾기</button><button class="btn" data-act="fb-done" data-id="' + f.id + '">처리 완료</button></div></div>';
    }).join("") + "</div>" + '<p class="t-caption muted">“처리 완료”를 누르면 목록에서 지워져요.</p>';
  }
  // 글에 나온 낱말이 제목에 가장 많이 들어 있는 행사를 찾아 행사 화면에서 검색한다.
  function findRelatedEvent(message) {
    var best = null, bestScore = 0;
    S.markers.forEach(function (m) {
      // 긴 낱말이 맞을수록 높은 점수 — "워크숍"보다 "동문초청워크숍"이 맞은 쪽을 고른다.
      var score = (m.title || "").split(/[\s\[\]().,·\-–—:\/]+/).filter(function (w) { return w.length >= 2 && !/^\d+$/.test(w) && message.indexOf(w) >= 0; })
        .reduce(function (sum, w) { return sum + w.length; }, 0);
      if (score > bestScore) { best = m; bestScore = score; }
    });
    return best;
  }
  function goEvents(search) {
    U.evSearch = search || ""; U.evPeriod = "all"; U.evFixOnly = false; U.evPage = 1;
    location.hash = "#/events";
  }

  /* ---------- 07 설문 ---------- */
  var AFFILIATION = { kaist_undergrad: "KAIST 학부생", kaist_grad: "KAIST 대학원생", postech_undergrad: "POSTECH 학부생", postech_grad: "POSTECH 대학원생", staff: "교직원", visitor: "기타 방문자" };
  function renderSurvey() {
    var d = S.sus || { count: 0, responses: [] };
    var html = titleHtml("설문", "SUS · NASA-TLX 응답. 평소 운영과 따로 보고, 설문을 다시 돌릴 때만 들어와요",
      d.count ? '<button class="btn" data-act="csv">CSV로 내려받기</button>' : "");
    if (!d.count) { view.innerHTML = html + '<div class="card empty">아직 응답이 없어요.</div>'; return; }
    var times = d.responses.map(function (r) { return r.created_at; }).sort();
    var stat = function (k, v, unit, sub) {
      return '<div class="stat"><span class="t-caption muted">' + k + '</span><span class="stat-value"><span class="t-display">' + v + "</span><span>" + unit + '</span></span><span class="t-caption muted">' + sub + "</span></div>";
    };
    html += '<div class="stats">' + stat("응답", d.count, "건", esc(fmtAgo(times[0])) + " ~ " + esc(fmtAgo(times[times.length - 1]))) +
      stat("평균 SUS", d.average_sus_score, "/ 100", "68점 이상이면 평균보다 좋은 편") +
      stat("평균 TLX", d.average_tlx_score == null ? "—" : d.average_tlx_score, "/ 100", "낮을수록 부담이 적음") + "</div>";
    html += '<div class="table-card"><table><thead><tr><th>응답 시각</th><th>소속</th><th>SUS</th><th>TLX</th><th>문항 1–10</th><th>한 줄 의견</th><th></th></tr></thead><tbody>' +
      d.responses.map(function (r) {
        return '<tr><td class="nowrap muted">' + esc(fmtAgo(r.created_at)) + "</td><td>" + esc(AFFILIATION[r.affiliation] || r.affiliation || "—") + "</td>" +
          '<td><span class="cell-title">' + r.sus_score + "</span></td><td>" + (r.tlx_score == null ? "—" : r.tlx_score) + "</td>" +
          '<td class="nowrap muted">' + [r.q1, r.q2, r.q3, r.q4, r.q5, r.q6, r.q7, r.q8, r.q9, r.q10].join(" ") + "</td>" +
          "<td>" + (r.comment ? esc(r.comment) : '<span class="muted">—</span>') + "</td>" +
          '<td><div class="cell-actions"><button class="link danger" data-act="sus-delete" data-id="' + r.id + '">삭제</button></div></td></tr>';
      }).join("") + "</tbody></table></div>";
    view.innerHTML = html;
  }
  function downloadCsv() {
    var rows = (S.sus && S.sus.responses) || [];
    if (!rows.length) return;
    var cols = Object.keys(rows[0]).filter(function (k) { return k !== "client_hash"; });
    var cell = function (v) { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var csv = [cols.join(",")].concat(rows.map(function (r) { return cols.map(function (k) { return cell(r[k]); }).join(","); })).join("\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" })); // BOM: 엑셀에서 한글이 깨지지 않게
    a.download = "mapit-survey-" + kstDateStr(kstNow()) + ".csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  /* ---------- 08 설정 ---------- */
  function renderSettings() {
    var sp = S.special || {};
    var on = !!sp.name;
    view.innerHTML = titleHtml("설정", "가끔 쓰는 기능을 모아 뒀어요") +
      '<div class="card"><div class="report-title"><h2 class="t-heading">특별 기간</h2><span class="label label--' + (on ? "done" : "neutral") + '">' +
      (on ? esc(sp.name + " · " + sp.start_date + " ~ " + sp.end_date) : "설정 없음") + "</span></div>" +
      '<p class="muted" style="margin-top:8px">축제나 대회 기간에 지도 위쪽에 이름을 띄우고 핀 색을 바꿔요. 기간이 지나면 저절로 꺼져요.</p>' +
      '<form id="spForm"><div class="fields">' +
      '<label class="field field--grow"><span class="t-caption">이름</span><input id="spName" class="input" placeholder="예: 가을 축제" value="' + esc(sp.name || "") + '" /></label>' +
      '<label class="field"><span class="t-caption">시작일</span><input id="spStart" class="input" type="date" value="' + esc(sp.start_date || "") + '" /></label>' +
      '<label class="field"><span class="t-caption">끝일</span><input id="spEnd" class="input" type="date" value="' + esc(sp.end_date || "") + '" /></label>' +
      '<label class="field"><span class="t-caption">핀 색</span><input id="spColor" class="input" type="color" value="' + esc(sp.marker_color || "#1D4ED8") + '" /></label></div>' +
      '<div class="buttons"><button class="btn btn--primary" type="submit">저장</button>' + (on ? '<button class="btn" type="button" data-act="sp-clear">해제</button>' : "") + "</div></form></div>" +
      '<div class="card setting-row"><div><h2 class="t-heading">지난 행사 정리</h2><p class="muted" style="margin-top:6px">끝난 지 3일이 넘은 행사와 그 제보를 지워요. 매일 자동으로도 실행되니 급할 때만 눌러요.</p></div><button class="btn" data-act="purge">지금 정리</button></div>' +
      '<div class="card setting-row"><div><h2 class="t-heading">관리자 시크릿</h2><p class="muted" style="margin-top:6px">이 브라우저에 저장돼 있어요. 다른 사람과 같이 쓰는 컴퓨터라면 나가기를 눌러 지워 주세요.</p></div><button class="btn btn--danger" data-act="logout">나가기</button></div>';
    $("spForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var body = { name: $("spName").value.trim(), start_date: $("spStart").value, end_date: $("spEnd").value, marker_color: $("spColor").value };
      if (!body.name || !body.start_date || !body.end_date) { toast("이름·시작일·끝일을 모두 채워 주세요.", true); return; }
      act(function () { return api("/admin/special-period", { method: "POST", body: body }); }, "특별 기간을 저장했어요.");
    });
  }

  /* ---------- 누름 처리 ---------- */
  /* ---------- 10·11 직접 등록 (한 곳 · 구간) — Figma Admin 357:573 ---------- */
  // 지도를 눌러 좌표를 찍는다. 한 곳은 가까운 건물 입구에 맞출 수 있고, 구간은 점을 차례로 찍어 선으로 잇는다.
  // 구간은 점마다 행사 줄이 하나씩 생기고 같은 zone_id로 묶인다(zone_order = 점 순서). 제목·기간·내용·분류는 구간 공통.
  var KAKAO_KEY = "__KAKAO_JS_KEY__"; // GET /admin이 env.KAKAO_JS_KEY로 바꿔 끼운다(사용자 화면과 같은 JavaScript 키)
  var CAMPUS = { lat: 36.3721, lng: 127.3604 };
  var SNAP_M = 60;                    // 이 거리 안에 건물 좌표가 있으면 "건물에 맞추기"를 권한다
  var LABEL_M = 90;                   // 구간 점 이름을 가까운 건물로 붙이는 거리
  // 분류 6종(2026-10-25 B14, Worker MARKER_CATEGORIES와 같게). 학술 vs 강연은 발표자가 아니라 내용 기준 —
  // 연구 발표 = 학술, 교육·커리어·대담 = 강연. 동아리 행사는 "행사"로 흡수. 학과 설명회는 11월 전공 배정 시즌용.
  var CATEGORIES = ["학술", "강연", "공연", "행사", "학과 설명회", "공사/통제"];
  var CATEGORY_TIPS = { "학술": "연구 발표·학회·콜로키움", "강연": "교육·커리어·대담(발표자가 교수여도 연구가 아니면 강연)", "공연": "공연·음악회·상영", "행사": "축제·전시·동아리 행사 등", "학과 설명회": "전공 배정 시즌 학과 설명회", "공사/통제": "공사·길 통제 구간" };
  var REF_LABEL = {
    st1: "새터반 1", st2: "새터반 2", st3: "새터반 3", st4: "새터반 4", st5: "새터반 5",
    st6: "새터반 6", st7: "새터반 7", st8: "새터반 8", st9: "새터반 9", st10: "새터반 10",
    sh: "새내기학생회", et: "에브리타임", in: "인스타그램", fd: "지인 전달",
    lt: "Lunatic", cc: "CCC", other: "그 외(알 수 없는 링크)",
  };
  var ZONE_CAT = "공사/통제";
  var CR = null, crMap = null, crOverlays = [], kakaoReady = null;

  function loadKakao() {
    if (window.kakao && window.kakao.maps && window.kakao.maps.LatLng) return Promise.resolve(window.kakao);
    if (kakaoReady) return kakaoReady;
    kakaoReady = new Promise(function (resolve, reject) {
      if (!KAKAO_KEY || KAKAO_KEY.indexOf("__") === 0) { reject(new Error("no-key")); return; }
      var s = document.createElement("script");
      s.src = "https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&appkey=" + encodeURIComponent(KAKAO_KEY);
      s.onload = function () { window.kakao.maps.load(function () { resolve(window.kakao); }); };
      s.onerror = function () { reject(new Error("load")); };
      document.head.appendChild(s);
    });
    kakaoReady.catch(function () { kakaoReady = null; });
    return kakaoReady;
  }
  async function loadBuildings() {
    if (S.buildings) return S.buildings;
    try { S.buildings = await api("/admin/buildings"); } catch (e) { S.buildings = []; }
    return S.buildings;
  }
  function distM(a, b) {
    var R = 6371000, toR = Math.PI / 180;
    var dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function nearestBuilding(p, within) {
    var best = null, bestD = Infinity;
    (S.buildings || []).forEach(function (b) { var d = distM(p, b); if (d < bestD) { bestD = d; best = b; } });
    return best && bestD <= within ? { code: best.code, name: best.name, lat: best.lat, lng: best.lng, dist: Math.round(bestD) } : null;
  }
  function shortName(name) { return String(name || "").replace(/\s*\([^)]*\)\s*$/, "").trim(); }
  function pointLabel(p, i) { var b = nearestBuilding(p, LABEL_M); return b ? shortName(b.name) + " 앞" : "점 " + (i + 1); }
  function newZoneId() { return "zone-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  // 구간 = 같은 zone_id 줄들. 순서대로 정렬해 돌려준다.
  function zoneGroups() {
    var by = {};
    S.markers.forEach(function (m) { if (m.zone_id) (by[m.zone_id] = by[m.zone_id] || []).push(m); });
    Object.keys(by).forEach(function (k) { by[k].sort(function (a, b) { return (a.zone_order || 0) - (b.zone_order || 0); }); });
    return by;
  }
  function routeText(labels) {
    labels = labels.filter(Boolean);
    if (labels.length > 3) labels = [labels[0], "…", labels[labels.length - 1]];
    return labels.join(" → ");
  }
  function zoneRoute(rows) { return routeText(rows.map(function (m) { return m.location_raw || m.building_name || ""; })); }
  // 선 모양 미리보기 — 지도 타일 없이 점만 비율대로 그린다(행사 탭 구간 줄, 구간 고르기 목록).
  function zoneThumbSvg(pts, w, h) {
    w = w || 84; h = h || 56;
    var ok = pts.filter(function (p) { return p.lat != null && p.lng != null; });
    if (ok.length < 2) return '<svg class="zone-thumb" width="' + w + '" height="' + h + '" aria-hidden="true"></svg>';
    var k = Math.cos(ok[0].lat * Math.PI / 180);
    var xs = ok.map(function (p) { return p.lng * k; }), ys = ok.map(function (p) { return p.lat; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var pad = 8, sc = Math.min((w - 2 * pad) / Math.max(maxX - minX, 1e-9), (h - 2 * pad) / Math.max(maxY - minY, 1e-9));
    var ox = (w - (maxX - minX) * sc) / 2, oy = (h - (maxY - minY) * sc) / 2;
    var xy = ok.map(function (p, i) { return [(ox + (xs[i] - minX) * sc).toFixed(1), (h - oy - (ys[i] - minY) * sc).toFixed(1)]; });
    return '<svg class="zone-thumb" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true">' +
      '<rect width="' + w + '" height="' + h + '" rx="8" fill="#e8eaed"/>' +
      '<polyline points="' + xy.map(function (q) { return q.join(","); }).join(" ") + '" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<polyline points="' + xy.map(function (q) { return q.join(","); }).join(" ") + '" fill="none" stroke="#e07b00" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + xy[0][0] + '" cy="' + xy[0][1] + '" r="3.5" fill="#e07b00" stroke="#fff" stroke-width="1.5"/></svg>';
  }

  // 경로: #/create(행사 탭) · #/create/zone · #/create/sub/<제출 id>(제보함) · #/zone/<zone_id>(구간 고치기)
  function creatorKey() { return U.route + "/" + (U.crArg || []).join("/"); }
  function blankCreator(mode, from) {
    return { key: creatorKey(), mode: mode, from: from, subId: null, raw: "", editZone: null, zoneChoice: "new", joinZone: "",
      title: "", category: mode === "zone" ? ZONE_CAT : "", food: "", foodNote: "", ds: "", de: "", ts: "", te: "", room: "", summary: "",
      click: null, snap: null, useSnap: true, points: [], drawing: true, moving: null, saving: false, dirty: false };
  }
  function initCreator() {
    var arg = U.crArg || [];
    if (U.route === "zone") {
      var rows = zoneGroups()[arg[0]];
      if (!rows) return null;
      var c = blankCreator("zone", "events"), f = rows[0];
      c.editZone = arg[0]; c.title = f.title || ""; c.category = CATEGORIES.indexOf(f.category) >= 0 ? f.category : ZONE_CAT; c.ds = f.date_start || ""; c.de = f.date_end || "";
      c.ts = f.time_start || ""; c.te = f.time_end || ""; c.summary = f.summary || ""; c.food = f.food || ""; c.foodNote = f.food_note || "";
      c.points = rows.map(function (m, i) { return { lat: m.lat, lng: m.lng, label: m.location_raw || pointLabel(m, i), code: m.building_code, name: m.building_name }; });
      c.drawing = false;
      return c;
    }
    if (arg[0] === "sub") {
      var s = S.submissions.filter(function (x) { return String(x.id) === String(arg[1]); })[0];
      var c2 = blankCreator("place", "inbox");
      if (s) { c2.subId = s.id; c2.raw = s.text || s.url || ""; c2.title = (splitSubmission(c2.raw).body.split("\n").filter(function (l) { return l.trim(); })[0] || "").trim().slice(0, TITLE_MAX); }
      return c2;
    }
    return blankCreator(arg[0] === "zone" ? "zone" : "place", "events");
  }
  function crBack() { return CR && CR.from === "inbox" ? "#/inbox/event" : "#/events"; }

  function renderCreator() {
    if (!CR || CR.key !== creatorKey()) {
      destroyCrMap();
      CR = initCreator();
      if (!CR) { toast("그 구간을 찾지 못했어요.", true); location.hash = "#/events"; return; }
    } else if ($("creator").querySelector(".cr")) {
      // 같은 화면을 다시 그릴 때(새로 고침 등)는 지도를 그대로 두고 입력 칸만 다시 그린다.
      syncCrForm(); renderCrForm(); renderCrMapUi(); drawCrOverlays();
      return;
    }
    var editing = !!CR.editZone;
    var heading = editing ? "구간 고치기" : "행사 직접 등록";
    var subRow = S.submissions.filter(function (x) { return x.id === CR.subId; })[0];
    var sub = CR.subId != null ? "행사 제보에서" + (subRow && subRow.created_at ? " · " + esc(fmtAgo(subRow.created_at)) : "") : editing ? "행사 탭에서 · 제목·기간·내용과 점을 함께 고쳐요" : "행사 탭에서 새로 만들기";
    $("creator").innerHTML =
      '<div class="cr" role="dialog" aria-modal="true" aria-labelledby="crHeading">' +
      '<div class="cr-top"><a class="link muted" href="' + crBack() + '" data-act="cr-cancel">← ' + (CR.from === "inbox" ? "제보함" : "행사") + "</a>" +
      '<div class="cr-top-title"><h1 id="crHeading" class="t-title">' + heading + '</h1><p class="t-caption muted">' + sub + "</p></div>" +
      '<div class="buttons">' + (editing ? '<button type="button" class="btn btn--danger" data-act="cr-zone-delete">구간 삭제</button>' : "") +
      '<button type="button" class="btn" data-act="cr-cancel">취소</button><button type="button" id="crSubmit" class="btn btn--primary" data-act="cr-submit"></button></div></div>' +
      '<div class="cr-body">' +
      (CR.raw ? '<section class="cr-raw"><div class="raw-head"><div class="raw-title"><span class="t-heading">원문</span><span class="t-caption muted">제보한 글 그대로</span></div><div class="raw-actions"><button type="button" class="link" data-act="raw-copy" data-v="crRawBody">복사</button></div></div><div id="crRawBody" class="raw-body">' + esc(CR.raw) + "</div></section>" : "") +
      '<section class="cr-map"><div id="crMap" class="cr-map-canvas"></div><div id="crMapTop" class="cr-map-top"></div><div id="crMapBottom" class="cr-map-bottom"></div><div id="crMapMsg" class="cr-map-msg" hidden></div></section>' +
      '<form id="crForm" class="cr-form" novalidate></form></div></div>';
    $("creator").hidden = false;
    document.body.classList.add("cr-open");
    renderCrForm();
    renderCrMapUi();
    loadBuildings().then(function () { if (CR) { if (CR.click) recomputeSnap(); renderCrForm(); renderCrMapUi(); } });
    setupCrMap();
  }
  function closeCreator() {
    destroyCrMap();
    CR = null;
    $("creator").hidden = true; $("creator").innerHTML = "";
    document.body.classList.remove("cr-open");
  }
  function destroyCrMap() { crOverlays.forEach(function (o) { o.setMap(null); }); crOverlays = []; crMap = null; }

  async function setupCrMap() {
    var el = $("crMap"); if (!el) return;
    try {
      var kakao = await loadKakao();
      if (!CR || !$("crMap")) return;
      var center = new kakao.maps.LatLng(CAMPUS.lat, CAMPUS.lng);
      crMap = new kakao.maps.Map($("crMap"), { center: center, level: 3 });
      kakao.maps.event.addListener(crMap, "click", function (ev) { onCrMapClick(ev.latLng.getLat(), ev.latLng.getLng()); });
      fitCrMap();
      drawCrOverlays();
    } catch (e) {
      var msg = $("crMapMsg");
      if (msg) { msg.hidden = false; msg.innerHTML = '<p class="t-heading">지도를 불러오지 못했어요</p><p class="muted">' + (e.message === "no-key" ? "지도 키가 설정되지 않았어요(백엔드 KAKAO_JS_KEY)." : "인터넷 연결이나 카카오 지도 도메인 등록을 확인해 주세요.") + "</p>"; }
    }
  }
  function fitCrMap() {
    if (!crMap) return;
    var kakao = window.kakao, pts = CR.mode === "zone" ? CR.points : (CR.click ? [placePoint()] : []);
    if (pts.length >= 2) { var b = new kakao.maps.LatLngBounds(); pts.forEach(function (p) { b.extend(new kakao.maps.LatLng(p.lat, p.lng)); }); crMap.setBounds(b, 60, 60, 60, 60); }
    else if (pts.length === 1) crMap.setCenter(new kakao.maps.LatLng(pts[0].lat, pts[0].lng));
  }
  function placePoint() { return CR.snap && CR.useSnap ? { lat: CR.snap.lat, lng: CR.snap.lng } : CR.click; }
  function recomputeSnap() { CR.snap = CR.click ? nearestBuilding(CR.click, SNAP_M) : null; }

  function onCrMapClick(lat, lng) {
    if (!CR || CR.saving) return;
    var p = { lat: lat, lng: lng };
    CR.dirty = true;
    if (CR.mode === "place") {
      CR.click = p; recomputeSnap(); CR.useSnap = !!CR.snap;
    } else if (CR.moving != null) {
      var mp = CR.points[CR.moving]; mp.lat = lat; mp.lng = lng; if (mp.autoLabel !== false) mp.label = pointLabel(p, CR.moving);
      CR.moving = null;
    } else if (CR.drawing) {
      CR.points.push({ lat: lat, lng: lng, label: pointLabel(p, CR.points.length), autoLabel: true });
    } else return;
    syncCrForm(); renderCrForm(); renderCrMapUi(); drawCrOverlays();
  }
  function crPinEl(cls, text) { var d = document.createElement("div"); d.className = cls; if (text != null) d.textContent = text; return d; }
  function drawCrOverlays() {
    crOverlays.forEach(function (o) { o.setMap(null); }); crOverlays = [];
    if (!crMap) return;
    var kakao = window.kakao, add = function (o) { o.setMap(crMap); crOverlays.push(o); };
    var LL = function (p) { return new kakao.maps.LatLng(p.lat, p.lng); };
    if (CR.mode === "place") {
      if (!CR.click) return;
      if (CR.snap && CR.useSnap) add(new kakao.maps.CustomOverlay({ position: LL(CR.click), content: crPinEl("cr-ghost"), xAnchor: 0.5, yAnchor: 0.5, zIndex: 1 }));
      add(new kakao.maps.CustomOverlay({ position: LL(placePoint()), content: crPinEl("cr-pin"), xAnchor: 0.5, yAnchor: 1, zIndex: 3 }));
      return;
    }
    if (CR.points.length >= 2) {
      var path = CR.points.map(LL);
      add(new kakao.maps.Polyline({ path: path, strokeWeight: 10, strokeColor: "#ffffff", strokeOpacity: 1, strokeStyle: "solid", zIndex: 1 }));
      add(new kakao.maps.Polyline({ path: path, strokeWeight: 6, strokeColor: "#e07b00", strokeOpacity: 1, strokeStyle: "solid", zIndex: 2 }));
    }
    CR.points.forEach(function (p, i) {
      var last = i === CR.points.length - 1 && CR.points.length > 1;
      add(new kakao.maps.CustomOverlay({ position: LL(p), content: crPinEl("cr-dot" + (last ? " cr-dot--end" : "") + (CR.moving === i ? " cr-dot--moving" : ""), String(i + 1)), xAnchor: 0.5, yAnchor: 0.5, zIndex: 3 }));
    });
  }
  function renderCrMapUi() {
    var top = $("crMapTop"), bottom = $("crMapBottom"); if (!top || !CR) return;
    if (CR.mode === "place") {
      top.innerHTML = '<div class="cr-chip"><i class="dot"></i>지도를 눌러 위치를 찍어요 · 건물 근처면 그 건물에 맞출 수 있어요</div>';
      bottom.innerHTML = CR.snap ? '<div class="cr-snap"><p class="t-body-med">가까운 건물 ' + esc(CR.snap.code) + " " + esc(shortName(CR.snap.name)) + " · " + CR.snap.dist + "m</p>" +
        '<div class="cr-snap-btns"><button type="button" class="opt' + (CR.useSnap ? " opt--on" : "") + '" data-act="cr-snap" data-v="1">' + (CR.useSnap ? "✓ " : "") + "건물 입구에 맞춤</button>" +
        '<button type="button" class="opt' + (!CR.useSnap ? " opt--on" : "") + '" data-act="cr-snap" data-v="0">' + (!CR.useSnap ? "✓ " : "") + "누른 자리 그대로</button></div></div>" : "";
      return;
    }
    var n = CR.points.length;
    top.innerHTML = '<div class="cr-chip cr-chip--tools"><i class="dot dot--zone"></i><span class="t-body-med">' +
      (CR.moving != null ? (CR.moving + 1) + "번 점을 옮길 자리를 눌러요" : CR.drawing ? "점 찍는 중 — 지도를 누를 때마다 다음 점 · " + n + "개" : "점 " + n + "개") + "</span>" +
      (CR.moving != null ? '<button type="button" class="btn btn--small" data-act="cr-move-cancel">옮기기 취소</button>'
        : (CR.drawing ? '<button type="button" class="btn btn--small" data-act="cr-undo"' + (n ? "" : " disabled") + '>마지막 점 지우기</button><button type="button" class="btn btn--small btn--primary" data-act="cr-draw" data-v="0"' + (n >= 2 ? "" : " disabled") + ">다 찍음</button>"
          : '<button type="button" class="btn btn--small" data-act="cr-draw" data-v="1">이어 찍기</button>')) + "</div>";
    bottom.innerHTML = '<div class="cr-chip cr-chip--note">길이 꺾이는 곳마다 점을 찍어요 · 목록에서 "옮기기"를 누르고 지도를 누르면 그 점이 옮겨져요</div>';
  }

  // 입력 칸 값을 CR에 옮긴다 — 다시 그리기 전에 꼭 부를 것(타이핑하던 값을 잃지 않게).
  function syncCrForm() {
    if (!CR || !$("crForm")) return;
    var v = function (id) { var el = $(id); return el ? el.value : null; };
    var pairs = [["crTitle", "title"], ["crDs", "ds"], ["crDe", "de"], ["crTs", "ts"], ["crTe", "te"], ["crRoom", "room"], ["crSummary", "summary"], ["crJoin", "joinZone"], ["crFoodNote", "foodNote"]];
    pairs.forEach(function (p) { var x = v(p[0]); if (x != null) CR[p[1]] = x; });
    document.querySelectorAll("[data-pt-label]").forEach(function (el) { var p = CR.points[Number(el.dataset.ptLabel)]; if (p && p.label !== el.value) { p.label = el.value; p.autoLabel = false; } });
  }
  function zoneOptions() {
    var g = zoneGroups();
    return Object.keys(g).filter(function (k) { return k !== CR.editZone; }).map(function (k) { return { id: k, title: g[k][0].title, route: zoneRoute(g[k]), rows: g[k] }; });
  }
  function renderCrForm() {
    var f = $("crForm"); if (!f || !CR) return;
    var editing = !!CR.editZone, zone = CR.mode === "zone";
    var inp = function (id, val, attrs) { return '<input id="' + id + '" class="input" value="' + esc(val) + '"' + (attrs || "") + " />"; };
    var field = function (label, body, right) { return '<div class="field"><div class="field-head"><span class="t-caption muted">' + label + "</span>" + (right || "") + "</div>" + body + "</div>"; };
    var html = "";
    if (!editing) html += field("모양", '<div class="cr-seg"><button type="button" data-act="cr-mode" data-v="place" aria-pressed="' + !zone + '">한 곳</button><button type="button" data-act="cr-mode" data-v="zone" aria-pressed="' + zone + '">구간 (공사·통제 등)</button></div>');
    if (zone && !editing) {
      var opts = zoneOptions();
      var radio = function (v, title, desc, extra) {
        return '<label class="run-opt cr-radio"><input type="radio" name="crZoneChoice" value="' + v + '"' + (CR.zoneChoice === v ? " checked" : "") + (v === "join" && !opts.length ? " disabled" : "") + ' data-act="cr-zone-choice" />' +
          '<span><span class="t-body-med">' + title + '</span><span class="t-caption muted">' + desc + "</span>" + (extra || "") + "</span></label>";
      };
      html += field("어느 구간", '<div class="run-options">' +
        radio("new", "새 구간 만들기", "제목·기간·내용을 아래에 한 번 적고, 지도에 점을 찍어요.") +
        radio("join", "있는 구간에 점 더하기", opts.length ? "고르면 그 구간의 점이 나오고, 이어서 찍은 점이 뒤에 붙어요." : "아직 만든 구간이 없어요.",
          CR.zoneChoice === "join" ? '<select id="crJoin" class="input cr-select" data-act-change="cr-join"><option value="">구간 고르기</option>' + opts.map(function (o) { return '<option value="' + esc(o.id) + '"' + (CR.joinZone === o.id ? " selected" : "") + ">" + esc(o.title + " · " + o.route) + "</option>"; }).join("") + "</select>" : "") + "</div>");
    }
    var joinLocked = zone && CR.zoneChoice === "join" && !editing;
    html += field("제목", inp("crTitle", CR.title, ' maxlength="' + TITLE_MAX + '"' + (joinLocked ? " disabled" : "")));
    html += field("분류", '<div class="cr-cats">' + CATEGORIES.map(function (c) { return '<button type="button" class="cat' + (c === ZONE_CAT ? " cat--zone" : "") + '" data-act="cr-cat" data-v="' + esc(c) + '" aria-pressed="' + (CR.category === c) + '" title="' + esc(CATEGORY_TIPS[c] || "") + '"' + (joinLocked ? " disabled" : "") + ">" + esc(c) + "</button>"; }).join("") + "</div>");
    if (foodOn()) html += field("식사·간식 제공", '<div id="crFood">' + foodPickerHtml(CR.food, CR.foodNote, "cr-food", "crFoodNote").replace("<input ", "<input" + (joinLocked ? " disabled" : "") + " ") + "</div>");
    html += '<div class="two">' + field("시작 날짜", inp("crDs", CR.ds, ' type="date"' + (joinLocked ? " disabled" : ""))) + field(zone ? "끝 날짜" : "끝 날짜 (여러 날일 때)", inp("crDe", CR.de, ' type="date"' + (joinLocked ? " disabled" : ""))) + "</div>";
    html += '<div class="two">' + field("시작 시간", inp("crTs", CR.ts, ' type="time"' + (joinLocked ? " disabled" : ""))) + field("끝 시간", inp("crTe", CR.te, ' type="time"' + (joinLocked ? " disabled" : ""))) + "</div>";
    if (zone) html += '<p class="t-caption muted cr-hint">시간을 비우면 하루 종일로 봐요.</p>';
    if (!zone) {
      var where = !CR.click ? '<div class="cr-loc cr-loc--empty">지도를 눌러 위치를 찍어 주세요.</div>'
        : '<div class="cr-loc"><p class="t-body-med">' + (CR.snap && CR.useSnap ? esc(CR.snap.code + " " + shortName(CR.snap.name)) + " — 입구에 맞춤" : CR.snap ? "누른 자리 그대로 (가까운 건물 " + esc(CR.snap.code) + ")" : "누른 자리 그대로 — 가까운 건물 없음") + "</p>" +
          '<p class="t-caption muted">' + placePoint().lat.toFixed(5) + ", " + placePoint().lng.toFixed(5) + " · 지도에서 다른 곳을 누르면 바뀌어요</p></div>";
      html += field("위치", where, CR.click ? '<button type="button" class="link" data-act="cr-clear-place">위치 지우기</button>' : "");
      html += field(CR.snap && CR.useSnap ? "건물 안 자리 (호실·층)" : "자리 설명 (예: 정문 앞 광장)", inp("crRoom", CR.room, ' maxlength="80"'));
    } else {
      var rows = CR.points.map(function (p, i) {
        var last = i === CR.points.length - 1;
        return '<li class="cr-pt' + (CR.moving === i ? " cr-pt--moving" : "") + '"><span class="cr-num' + (last && CR.points.length > 1 ? " cr-num--end" : "") + '">' + (i + 1) + "</span>" +
          '<span class="cr-pt-main"><input class="input cr-pt-label" data-pt-label="' + i + '" value="' + esc(p.label || "") + '" maxlength="40" aria-label="' + (i + 1) + '번 점 이름" />' +
          '<span class="t-caption muted">' + Number(p.lat).toFixed(5) + ", " + Number(p.lng).toFixed(5) + "</span></span>" +
          '<button type="button" class="link" data-act="cr-pt-move" data-v="' + i + '">' + (CR.moving === i ? "옮기는 중" : "옮기기") + "</button>" +
          '<button type="button" class="icon-btn" data-act="cr-pt-up" data-v="' + i + '" aria-label="위로"' + (i === 0 ? " disabled" : "") + ">↑</button>" +
          '<button type="button" class="icon-btn" data-act="cr-pt-down" data-v="' + i + '" aria-label="아래로"' + (last ? " disabled" : "") + ">↓</button>" +
          '<button type="button" class="icon-btn" data-act="cr-pt-del" data-v="' + i + '" aria-label="' + (i + 1) + '번 점 지우기">✕</button></li>';
      }).join("");
      html += field("점 (순서대로 이어짐 · 이름은 가까운 건물로 자동)", CR.points.length ? '<ol class="cr-pts">' + rows + "</ol>" : '<div class="cr-loc cr-loc--empty">지도를 눌러 첫 점을 찍어 주세요. 점이 2개 이상이어야 구간이 돼요.</div>',
        !CR.drawing ? '<button type="button" class="link" data-act="cr-draw" data-v="1">지도에서 더 찍기</button>' : "");
    }
    html += field("내용", '<textarea id="crSummary" class="input input--area" maxlength="' + SUMMARY_MAX + '" placeholder="사용자 화면의 행사 상세에 보이는 글 — **굵게**, ==초록==, [글](주소)를 쓸 수 있어요"' + (joinLocked ? " disabled" : "") + ">" + esc(CR.summary) + "</textarea>");
    if (zone) html += '<p class="t-caption muted cr-hint">제목·기간·내용·분류는 구간 전체에 한 번만 적어요. 저장하면 점마다 행사 줄이 생기고 같은 구간으로 묶여요.</p>';
    else if (CR.subId != null) html += '<p class="t-caption muted cr-hint">등록하면 이 제보는 "반영됨"으로 바뀌어요.</p>';
    f.innerHTML = html;
    var btn = $("crSubmit");
    if (btn) { btn.textContent = CR.saving ? "저장 중…" : CR.editZone ? "저장" : zone && CR.zoneChoice === "join" ? "구간에 점 더하기" : zone ? "구간 등록" + (CR.points.length ? " (점 " + CR.points.length + "개)" : "") : "등록"; btn.disabled = CR.saving; }
  }
  function joinZone(id) {
    var rows = zoneGroups()[id];
    CR.joinZone = id || "";
    var drawn = CR.points.filter(function (p) { return !p.fromZone; });
    if (!rows) { CR.points = drawn; return; }
    var f = rows[0];
    CR.title = f.title || ""; CR.category = CATEGORIES.indexOf(f.category) >= 0 ? f.category : ZONE_CAT; CR.food = f.food || ""; CR.foodNote = f.food_note || ""; CR.ds = f.date_start || ""; CR.de = f.date_end || ""; CR.ts = f.time_start || ""; CR.te = f.time_end || ""; CR.summary = f.summary || "";
    CR.points = rows.map(function (m, i) { return { lat: m.lat, lng: m.lng, label: m.location_raw || pointLabel(m, i), code: m.building_code, name: m.building_name, fromZone: true, autoLabel: false }; }).concat(drawn);
  }
  function crExpiresDate() { return CR.de || CR.ds; }
  function validateCr() {
    if (!CR.title.trim()) return "제목을 입력해 주세요.";
    if (!CR.ds) return "시작 날짜를 입력해 주세요.";
    if (CR.de && CR.de < CR.ds) return "끝 날짜가 시작 날짜보다 앞이에요.";
    if (CR.ts && CR.te && !CR.de && CR.te < CR.ts) return "끝 시간이 시작 시간보다 앞이에요.";
    if (CR.mode === "place" && !CR.click) return "지도를 눌러 위치를 찍어 주세요.";
    if (CR.mode === "zone" && CR.points.length < 2) return "점을 2개 이상 찍어 주세요.";
    if (CR.mode === "zone" && CR.zoneChoice === "join" && !CR.editZone && !CR.joinZone) return "점을 더할 구간을 골라 주세요.";
    return null;
  }
  function sharedBody() {
    var b = { title: CR.title.trim(), category: CATEGORIES.indexOf(CR.category) >= 0 ? CR.category : null, date_start: CR.ds, date_end: CR.de && CR.de !== CR.ds ? CR.de : null,
      time_start: CR.ts || null, time_end: CR.te || null, summary: CR.summary.trim() || null };
    if (foodOn()) { b.food = CR.food || null; b.food_note = CR.food ? (CR.foodNote || "").trim() || null : null; }
    return b;
  }
  async function submitCreator() {
    syncCrForm();
    var err = validateCr();
    if (err) { toast(err, true); return; }
    CR.saving = true; renderCrForm();
    try {
      var msg, back = crBack();
      if (CR.mode === "place") {
        var p = placePoint(), snapped = !!(CR.snap && CR.useSnap);
        var marker = Object.assign(sharedBody(), { lat: p.lat, lng: p.lng, room: CR.room.trim() || null,
          building_code: snapped ? CR.snap.code : null, building_name: snapped ? CR.snap.name : null, geocode_source: snapped ? "manual_snap" : "manual_click" });
        await api("/admin/markers", { method: "POST", body: CR.subId != null ? { marker: marker, submission_id: CR.subId } : { marker: marker } });
        msg = "행사를 등록했어요.";
      } else {
        var zid = CR.editZone || (CR.zoneChoice === "join" ? CR.joinZone : newZoneId());
        var points = CR.points.map(function (q, i) {
          var b = nearestBuilding(q, LABEL_M);
          return { lat: q.lat, lng: q.lng, label: (q.label || "").trim() || pointLabel(q, i), building_code: b ? b.code : null, building_name: b ? b.name : null };
        });
        await api("/admin/zones/" + encodeURIComponent(zid), { method: "PUT", body: Object.assign(sharedBody(), { points: points }) });
        msg = CR.editZone ? "구간을 고쳤어요." : CR.zoneChoice === "join" ? "구간에 점을 더했어요." : "구간을 등록했어요.";
      }
      closeCreator();
      location.hash = back;
      await loadAll(true);
      toast(msg);
    } catch (e) {
      if (CR) { CR.saving = false; renderCrForm(); }
      if (e.message !== "unauthorized") toast("저장하지 못했어요. 잠시 뒤 다시 해 주세요.", true);
    }
  }
  async function cancelCreator() {
    syncCrForm();
    var dirty = CR && (CR.dirty || (CR.title && !CR.subId) || CR.summary);
    if (dirty && !CR.editZone && !(await ask("등록을 그만둘까요?", "찍은 위치와 적은 내용이 사라져요.", "그만두기", true))) return;
    var back = crBack();
    closeCreator();
    location.hash = back;
  }
  async function deleteZone(zid, title) {
    if (!(await ask("이 구간을 삭제할까요?", "“" + title + "” — 구간의 점과 선이 지도에서 모두 사라지고 되돌릴 수 없어요.", "구간 삭제", true))) return;
    try {
      await api("/admin/zones/" + encodeURIComponent(zid), { method: "DELETE" });
      if (CR && CR.editZone === zid) { closeCreator(); location.hash = "#/events"; }
      await loadAll(true);
      toast("구간을 삭제했어요.");
    } catch (e) { if (e.message !== "unauthorized") toast("삭제하지 못했어요.", true); }
  }
  async function deleteVisitSource(ref, label) {
    if (!(await ask("“" + label + "” 유입 기록을 지울까요?", "이 채널로 기록된 방문자 수가 전부 사라져요(테스트 데이터 정리용). 되돌릴 수 없어요.", "기록 삭제", true))) return;
    try {
      await api("/admin/visit-sources?ref=" + encodeURIComponent(ref), { method: "DELETE" });
      await loadAll(true);
      toast("“" + label + "” 유입 기록을 지웠어요.");
    } catch (e) { if (e.message !== "unauthorized") toast("지우지 못했어요.", true); }
  }
  // 직접 등록 화면의 클릭 — 처리했으면 true
  async function creatorClick(a, el) {
    if (!CR) return false;
    var i = Number(el.dataset.v);
    var redraw = function () { renderCrForm(); renderCrMapUi(); drawCrOverlays(); };
    if (a === "cr-cancel") { cancelCreator(); }
    else if (a === "cr-submit") submitCreator();
    else if (a === "cr-zone-delete") deleteZone(CR.editZone, CR.title);
    else if (a === "cr-mode") { syncCrForm(); if (CR.mode !== el.dataset.v) { CR.mode = el.dataset.v; if (CR.mode === "zone" && !CR.category) CR.category = ZONE_CAT; if (CR.mode === "place" && CR.category === ZONE_CAT) CR.category = ""; CR.moving = null; } redraw(); fitCrMap(); }
    else if (a === "cr-food") { syncCrForm(); CR.food = el.dataset.v; renderCrForm(); if (CR.food && $("crFoodNote")) $("crFoodNote").focus(); }
    else if (a === "cr-cat") { syncCrForm(); CR.category = CR.category === el.dataset.v ? "" : el.dataset.v; renderCrForm(); }
    else if (a === "cr-snap") { syncCrForm(); CR.useSnap = el.dataset.v === "1"; redraw(); }
    else if (a === "cr-clear-place") { syncCrForm(); CR.click = null; CR.snap = null; redraw(); }
    else if (a === "cr-undo") { syncCrForm(); CR.points.pop(); redraw(); }
    else if (a === "cr-draw") { syncCrForm(); CR.drawing = el.dataset.v === "1"; CR.moving = null; redraw(); }
    else if (a === "cr-move-cancel") { CR.moving = null; redraw(); }
    else if (a === "cr-pt-move") { syncCrForm(); CR.moving = CR.moving === i ? null : i; redraw(); }
    else if (a === "cr-pt-up" || a === "cr-pt-down") {
      syncCrForm(); var j = a === "cr-pt-up" ? i - 1 : i + 1;
      if (j >= 0 && j < CR.points.length) { var t = CR.points[i]; CR.points[i] = CR.points[j]; CR.points[j] = t; CR.dirty = true; }
      CR.moving = null; redraw();
    }
    else if (a === "cr-pt-del") { syncCrForm(); CR.points.splice(i, 1); CR.moving = null; CR.dirty = true; redraw(); }
    else if (a === "cr-zone-choice") { syncCrForm(); CR.zoneChoice = el.value; if (el.value === "new") { CR.points = CR.points.filter(function (p) { return !p.fromZone; }); CR.joinZone = ""; } redraw(); fitCrMap(); }
    else return false;
    return true;
  }

  document.addEventListener("click", async function (e) {
    var el = e.target.closest("[data-act]");
    if (!el) return;
    var a = el.dataset.act, id = el.dataset.id, v = el.dataset.v;
    if (a.indexOf("cr-") === 0) { if (el.tagName === "A") e.preventDefault(); if (await creatorClick(a, el)) return; }
    if (a === "zone-delete") { var zr = zoneGroups()[v]; deleteZone(v, zr ? zr[0].title : ""); return; }
    if (a === "source-delete") { deleteVisitSource(v, REF_LABEL[v] || v); return; }
    if (a === "reload") loadAll();
    else if (a === "logout") showGate();
    else if (a === "fix-only") { U.evFixOnly = true; U.evPeriod = "upcoming"; U.evSearch = ""; }
    else if (a === "period") { U.evPeriod = v; U.evPage = 1; renderEvents(); }
    else if (a === "ev-page") { U.evPage = Number(v); updateEvents(); window.scrollTo(0, 0); }
    else if (a === "ev-select") { String(id).split(",").forEach(function (x) { if (el.checked) U.evSelected[x] = true; else delete U.evSelected[x]; }); updateEvents(); }
    else if (a === "ev-all") {
      var list = filteredEvents().slice((U.evPage - 1) * PAGE_SIZE, U.evPage * PAGE_SIZE);
      list.forEach(function (m) { (m._zone || [m]).forEach(function (x) { if (el.checked) U.evSelected[x.id] = true; else delete U.evSelected[x.id]; }); });
      updateEvents();
    }
    else if (a === "ev-clear") { U.evSelected = {}; updateEvents(); }
    else if (a === "ev-title") { var tm = markerById(id); if (tm) { U.evEditing = id; U.evDraft = tm.title; updateEvents(); } }
    else if (a === "ev-title-save") saveTitle();
    else if (a === "ev-title-cancel") { U.evEditing = null; updateEvents(); }
    else if (a === "ev-edit") openDrawer(id);
    else if (a === "ed-cat") { var on = el.getAttribute("aria-pressed") === "true"; document.querySelectorAll("#edCat .cat").forEach(function (b) { b.setAttribute("aria-pressed", "false"); }); if (!on) el.setAttribute("aria-pressed", "true"); }
    else if (a === "ed-food") { document.querySelectorAll("#edFood [data-act=ed-food]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === el)); }); $("edFoodNote").hidden = !v; if (v) $("edFoodNote").focus(); }
    else if (a === "ed-food-ok") { var fm = markerById(id); if (fm && await patchMarker(id, { food: fm.food }, "식사·간식 값을 확인했어요.")) { var p = el.closest(".food-check"); if (p) p.remove(); if (U.route === "events") updateEvents(); } }
    else if (a === "drawer-close") closeDrawer();
    else if (a === "raw-show") setRawPane(true);
    else if (a === "raw-hide") setRawPane(false);
    else if (a === "raw-copy") copyRaw(v);
    else if (a === "raw-row") { U.rawRowId = String(U.rawRowId) === String(id) ? null : id; updateEvents(); }
    else if (a === "ev-reset-field") resetField(id, el.dataset.field);
    else if (a === "ev-bold") toggleWrap("**", "굵게");
    else if (a === "ev-green") toggleWrap("==", "초록으로");
    else if (a === "ev-link") insertLink();
    else if (a === "ev-list") togglePrefix("- ");
    else if (a === "ev-heading") togglePrefix("## ");
    else if (a === "ev-delete") deleteEvents([id]);
    else if (a === "ev-end") endEvent(id);
    else if (a === "ev-unend") unendEvent(id);
    else if (a === "ev-delete-selected") deleteEvents(Object.keys(U.evSelected));
    else if (a === "inbox-tab") { location.hash = "#/inbox/" + v; }
    else if (a === "resolve") {
      if (await ask("이 행사에 쌓인 제보를 모두 지울까요?", "행사는 그대로 남고, 종료·장소변경 표시가 사라져요.", "제보 지우기", true))
        act(function () { return api("/admin/markers/" + id + "/resolve", { method: "POST" }); }, "제보를 지웠어요.");
    }
    else if (a === "expire") {
      if (await ask("이 행사를 지도에서 내릴까요?", "사용자 화면에서 바로 사라져요. 3일 동안은 “지난 행사”에 남아 있어요.", "지도에서 내리기", false))
        act(function () { return api("/admin/markers/" + id + "/expire", { method: "POST" }); }, "지도에서 내렸어요.");
    }
    else if (a === "report-delete") act(function () { return api("/admin/reports/" + id, { method: "DELETE" }); }, "제보 1건을 지웠어요.");
    else if (a === "sub-toggle") { if (U.subOpen[id]) delete U.subOpen[id]; else U.subOpen[id] = true; renderInbox(); }
    else if (a === "sub-find") goEvents(v);
    else if (a === "sub-delete") {
      if (await ask("이 행사 제보를 지울까요?", "제보 기록만 지워져요. 이미 지도에 올라간 행사는 그대로 남아요.", "삭제", true))
        act(function () { return api("/admin/submissions/" + id, { method: "DELETE" }); }, "행사 제보를 지웠어요.");
    }
    else if (a === "fb-done") act(function () { return api("/admin/feedback/" + id, { method: "DELETE" }); }, "처리 완료로 표시했어요.");
    else if (a === "fb-find") {
      var f = S.feedback.filter(function (x) { return String(x.id) === String(id); })[0];
      var m = f && findRelatedEvent(f.message);
      if (!m) toast("글과 맞는 행사를 찾지 못했어요. 행사 화면에서 직접 검색해 주세요.");
      goEvents(m ? m.title : "");
    }
    else if (a === "csv") downloadCsv();
    else if (a === "sus-delete") {
      if (await ask("이 응답을 지울까요?", "설문 평균에서도 빠지고 되돌릴 수 없어요.", "삭제", true))
        act(function () { return api("/admin/survey/sus/" + id, { method: "DELETE" }); }, "응답을 지웠어요.");
    }
    else if (a === "sp-clear") {
      if (await ask("특별 기간을 해제할까요?", "지도 위쪽의 이름과 핀 색이 원래대로 돌아가요.", "해제", false))
        act(function () { return api("/admin/special-period", { method: "DELETE" }); }, "특별 기간을 해제했어요.");
    }
    else if (a === "purge") {
      if (await ask("지난 행사를 지금 정리할까요?", "끝난 지 3일이 넘은 행사와 그 제보가 지워지고 되돌릴 수 없어요.", "지금 정리", true)) {
        try {
          var data = await api("/admin/purge-expired", { method: "POST" });
          await loadAll(true);
          toast("지난 행사 " + data.purged + "건을 정리했어요.");
        } catch (err) { if (err.message !== "unauthorized") toast("정리하지 못했어요.", true); }
      }
    }
  });
  // 제목 바로 고치기 · 수정 창의 입력과 저장
  document.addEventListener("input", function (e) {
    if (e.target.id === "evTitleInput") U.evDraft = e.target.value;
    else if (e.target.id === "edSummary") updatePreview();
  });
  document.addEventListener("keydown", function (e) {
    if (CAN.bold && e.target.id === "edSummary" && (e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "b" || e.key === "B")) { e.preventDefault(); toggleWrap("**", "굵게"); }
  });
  document.addEventListener("submit", function (e) {
    if (e.target.dataset.form === "ev-title") { e.preventDefault(); saveTitle(); }
    else if (e.target.id === "drawerForm") { e.preventDefault(); saveDrawer(); }
  });
  document.addEventListener("change", function (e) {
    if (e.target.id === "crJoin" && CR) { syncCrForm(); joinZone(e.target.value); renderCrForm(); renderCrMapUi(); drawCrOverlays(); fitCrMap(); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !$("confirm").hidden) return;
    if (CR) { if (CR.moving != null) { CR.moving = null; renderCrForm(); renderCrMapUi(); drawCrOverlays(); } else cancelCreator(); }
    else if (U.drawerId != null) closeDrawer();
    else if (U.evEditing != null) { U.evEditing = null; updateEvents(); }
  });
  $("drawer").addEventListener("mousedown", function (e) { if (e.target === $("drawer")) closeDrawer(); });
  $("refreshBtn").addEventListener("click", function () { loadAll(true).then(function (ok) { if (ok) toast("새로 불러왔어요."); }); });
  $("logoutBtn").addEventListener("click", function () { showGate(); });
  $("gateForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var secret = $("secret").value.trim();
    if (!secret) { $("gateError").textContent = "시크릿을 입력해 주세요."; $("gateError").hidden = false; return; }
    localStorage.setItem(LS_KEY, secret);
    showApp();
  });

  var RAIL_KEY = "mapit_admin_rail";
  function setRail(on, save) {
    $("app").classList.toggle("app--rail", on);
    var b = $("railBtn"); b.setAttribute("aria-label", on ? "메뉴 펼치기" : "메뉴 접기"); b.querySelector(".nav-label").textContent = on ? "메뉴 펼치기" : "메뉴 접기";
    if (save) { try { localStorage.setItem(RAIL_KEY, on ? "1" : "0"); } catch (e) {} }
  }
  try { setRail(localStorage.getItem(RAIL_KEY) === "1"); } catch (e) {}
  $("railBtn").addEventListener("click", function () { setRail(!$("app").classList.contains("app--rail"), true); });
  if (localStorage.getItem(LS_KEY)) showApp(); else showGate();
</script>
</body>
</html>`;
