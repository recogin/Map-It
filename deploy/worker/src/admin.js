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
    <a class="sidebar-link" href="https://mapit.dlszing13.workers.dev/" target="_blank" rel="noopener" data-tip="사용자 화면 열기"><svg class="nav-icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3.5M11.5 4H16v4.5M16 4l-7 7"/></svg><span class="nav-label">사용자 화면 열기</span></a>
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
    end: true,     // POST /admin/markers/:id/end — 관리자 종료 처리(회색 핀으로 3일 남음). 되돌리기는 reset-field(expires_at)
  };
  var TITLE_MAX = 120;   // 자동 추출기가 제목을 자르는 길이(core/regex_utils.py _TITLE_MAX_LEN)와 같게
  var SUMMARY_MAX = 2000;

  var S = { markers: [], reports: [], feedback: [], submissions: [], sus: null, hours: [], special: null };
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
    var res = await fetch(path, { method: opts.method || "GET", headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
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
  // 백엔드가 hand_edited_fields(손으로 고친 칸 이름 목록)를 내려 줄 때만 보인다.
  var FIELD_NAMES = { title: "제목", summary: "내용", expires_at: "종료 시각", daily_recurring: "진행 방식", category: "분류" };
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
        api("/admin/survey/sus"), api("/admin/hourly-visits"), api("/admin/special-period"),
      ]);
      S.markers = r[0]; S.reports = r[1]; S.feedback = r[2]; S.submissions = r[3]; S.sus = r[4]; S.hours = r[5].hours || []; S.special = r[6];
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
    var route = ["overview", "events", "inbox", "survey", "settings"].indexOf(parts[0]) >= 0 ? parts[0] : "overview";
    U.route = route;
    if (route === "inbox" && ["field", "event", "issue"].indexOf(parts[1]) >= 0) U.inboxTab = parts[1];
  }
  window.addEventListener("hashchange", function () { readRoute(); render(); window.scrollTo(0, 0); });

  function render() {
    document.querySelectorAll(".nav-item").forEach(function (a) {
      if (a.dataset.route === U.route) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    var c = inboxCounts(), total = c.field + c.event + c.issue;
    $("navInboxCount").textContent = total;
    $("navInboxCount").hidden = !total;
    $("navInboxCount").parentNode.dataset.tip = "제보함" + (total ? " · " + total : "");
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
    if (pending) todos.push(["처리를 기다리는 행사 제보 " + pending + "건", "매시 17분에 자동으로 처리돼요", "#/inbox/event"]);
    if (noGeo) todos.push(["좌표 없는 행사 " + noGeo + "건", "지도에 안 보이는 상태예요", "#/events"]);
    if (S.feedback.length) todos.push(["오류 제보 " + S.feedback.length + "건", "가장 오래된 것: " + fmtAgo(S.feedback[S.feedback.length - 1].created_at), "#/inbox/issue"]);
    var todoHtml = '<div class="card"><h2 class="t-heading" style="margin-bottom:8px">지금 처리할 일</h2>' +
      (todos.length ? todos.map(function (t) {
        return '<a class="todo" href="' + t[2] + '"' + (t[2] === "#/events" ? ' data-act="fix-only"' : "") + '><div><p class="t-body-med">' + esc(t[0]) + '</p><p class="t-caption muted todo-sub">' + esc(t[1]) + '</p></div><span class="t-title muted">›</span></a>';
      }).join("") : '<p class="empty">지금 처리할 일이 없어요.</p>') + "</div>";
    view.innerHTML = html + '<div class="columns">' + chart + todoHtml + "</div>";
  }

  /* ---------- 02 행사 ---------- */
  function filteredEvents() {
    var q = U.evSearch.trim().toLowerCase();
    var list = S.markers.filter(function (m) {
      if (U.evPeriod === "upcoming" && isPast(m)) return false;
      if (U.evPeriod === "past" && !isPast(m)) return false;
      if (U.evFixOnly && !needsFix(m)) return false;
      if (q && ((m.title || "") + " " + place(m)).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = function (m) { return m.date_start + " " + (m.time_start || "99:99"); };
    list.sort(function (a, b) { return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0; });
    if (U.evPeriod === "past") list.reverse();
    return list;
  }
  function renderEvents() {
    var up = S.markers.filter(function (m) { return !isPast(m); }).length;
    var seg = function (key, text) { return '<button type="button" data-act="period" data-v="' + key + '" aria-pressed="' + (U.evPeriod === key) + '">' + text + "</button>"; };
    view.innerHTML = titleHtml("행사", "자동으로 올라온 행사를 한꺼번에 확인하고 정리해요") +
      '<div class="toolbar"><input id="evSearch" class="input" type="search" placeholder="제목·장소 검색" aria-label="제목·장소 검색" value="' + esc(U.evSearch) + '" />' +
      '<div class="segment segment--sm">' + seg("upcoming", "다가오는 행사 " + up) + seg("past", "지난 행사 " + (S.markers.length - up)) + seg("all", "전체 " + S.markers.length) + "</div>" +
      '<label class="toggle"><input id="evFixOnly" class="check" type="checkbox"' + (U.evFixOnly ? " checked" : "") + " />손볼 것만 <span id=\"evFixCount\"></span></label></div>" +
      '<div id="evBody"></div>';
    $("evSearch").addEventListener("input", function (e) { U.evSearch = e.target.value; U.evPage = 1; updateEvents(); });
    $("evFixOnly").addEventListener("change", function (e) { U.evFixOnly = e.target.checked; U.evPage = 1; updateEvents(); });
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

    var html = "";
    if (selectedIds.length) {
      html += '<div class="bulk"><span class="t-body-med">' + selectedIds.length + '건 선택됨</span><div class="bulk-actions"><button class="btn btn--ghost" data-act="ev-clear">선택 해제</button><button class="btn btn--danger" data-act="ev-delete-selected">선택한 행사 삭제</button></div></div>';
    }
    if (!rows.length) {
      html += '<div class="card empty">' + (S.markers.length ? "조건에 맞는 행사가 없어요." : "등록된 행사가 없어요.") + "</div>";
    } else {
      var allOn = rows.every(function (m) { return U.evSelected[m.id]; });
      html += '<div class="table-card"><table><thead><tr><th style="width:38px"><input class="check" type="checkbox" data-act="ev-all" aria-label="이 쪽 모두 선택"' + (allOn ? " checked" : "") + " /></th><th>제목</th><th>일시</th><th>장소</th><th>상태</th><th>출처</th><th></th></tr></thead><tbody>" +
        rows.map(function (m) {
          var on = !!U.evSelected[m.id];
          return '<tr class="' + (on ? "selected" : "") + '"><td><input class="check" type="checkbox" data-act="ev-select" data-id="' + m.id + '" aria-label="선택"' + (on ? " checked" : "") + " /></td>" +
            "<td>" + titleCellHtml(m) + "</td>" +
            '<td class="nowrap">' + esc(fmtWhen(m)) + "</td>" +
            "<td>" + (place(m) ? esc(place(m)) : '<span class="muted">장소 없음</span>') + "</td>" +
            "<td>" + labelsHtml(markerFlags(m).concat(endNote(m)).concat(editedNote(m))) + "</td>" +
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
    if (head && now && String(U.drawerId) === String(id)) head.outerHTML = fieldHead(now, field, field === "title" ? "edTitle" : "edSummary");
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
  function renderInbox() {
    var c = inboxCounts();
    var tab = function (key, text, n) { return '<button type="button" data-act="inbox-tab" data-v="' + key + '" aria-pressed="' + (U.inboxTab === key) + '">' + text + ' <span class="count">' + n + "</span></button>"; };
    var html = titleHtml("제보함", "사용자가 보낸 제보를 확인하고 지도에 반영해요") +
      '<div class="tabs-row"><div class="segment">' + tab("field", "현장 제보", c.field) + tab("event", "행사 제보", c.event) + tab("issue", "오류 제보", c.issue) + "</div>" +
      (U.inboxTab === "event" ? '<span class="t-caption muted">매시 17분에 자동으로 처리돼요</span>' : "") + "</div>";
    view.innerHTML = html + ({ field: inboxField, event: inboxEvent, issue: inboxIssue })[U.inboxTab]();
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
  document.addEventListener("click", async function (e) {
    var el = e.target.closest("[data-act]");
    if (!el) return;
    var a = el.dataset.act, id = el.dataset.id, v = el.dataset.v;
    if (a === "reload") loadAll();
    else if (a === "logout") showGate();
    else if (a === "fix-only") { U.evFixOnly = true; U.evPeriod = "upcoming"; U.evSearch = ""; }
    else if (a === "period") { U.evPeriod = v; U.evPage = 1; renderEvents(); }
    else if (a === "ev-page") { U.evPage = Number(v); updateEvents(); window.scrollTo(0, 0); }
    else if (a === "ev-select") { if (el.checked) U.evSelected[id] = true; else delete U.evSelected[id]; updateEvents(); }
    else if (a === "ev-all") {
      var list = filteredEvents().slice((U.evPage - 1) * PAGE_SIZE, U.evPage * PAGE_SIZE);
      list.forEach(function (m) { if (el.checked) U.evSelected[m.id] = true; else delete U.evSelected[m.id]; });
      updateEvents();
    }
    else if (a === "ev-clear") { U.evSelected = {}; updateEvents(); }
    else if (a === "ev-title") { var tm = markerById(id); if (tm) { U.evEditing = id; U.evDraft = tm.title; updateEvents(); } }
    else if (a === "ev-title-save") saveTitle();
    else if (a === "ev-title-cancel") { U.evEditing = null; updateEvents(); }
    else if (a === "ev-edit") openDrawer(id);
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
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !$("confirm").hidden) return;
    if (U.drawerId != null) closeDrawer();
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
