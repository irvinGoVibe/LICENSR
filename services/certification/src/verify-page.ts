export const verifyPage = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Certificate verification — Licensr</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400..700&family=Mona+Sans:wght@800..900&display=swap" media="print" onload="this.media='all'">
<style>
  /* Licensr Industrial, light theme. Token values copied from services/landing/styles/tokens.css
     (rules: services/landing/DESIGN.md §2-§6). That file is the original: change values there first.
     This page has no dark theme. */
  :root {
    color-scheme: light;
    --bg: #F3F3F2;
    --surface: #fff;
    --surface-sunk: #E8E7E4;
    --ink: #15171B;
    --ink-2: #56585F;
    --line: #D7D8DD;
    --line-strong: #80838A;
    --accent: #D83E00;
    --accent-text: #A83200;
    --accent-hover: #B83500;
    --on-accent: #fff;
    --accent-tint: #FFF3EB;
    --danger: #C62A2F;
    --focus: #D83E00;
    /* Font roles from DESIGN.md §4: Mona Sans for display, Inter for text and data. */
    --display: "Mona Sans", Inter, system-ui, -apple-system, sans-serif;
    --sans: Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
    --mono: ui-monospace, "SFMono-Regular", Consolas, "Liberation Mono", monospace;
    --radius: 12px;
    --dur-ui: 180ms;
    --ease: cubic-bezier(.23, 1, .32, 1);
  }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 400 16px/1.55 var(--sans); -webkit-font-smoothing: antialiased; }
  :where(button,input,select) { font: inherit; }
  button { cursor: pointer; }
  a { color: var(--accent-text); text-decoration-thickness: 1px; text-underline-offset: 3px; transition: color var(--dur-ui) var(--ease), text-decoration-color var(--dur-ui) var(--ease); }
  :focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  :where(h1,h2,h3,h4,p,dl,dd) { margin: 0; }
  .wrap { width: min(100% - 80px, 1112px); margin-inline: auto; }
  .top { border-bottom: 1px solid var(--line); }
  .top .wrap { display: flex; align-items: center; justify-content: space-between; gap: 18px; min-height: 64px; }
  .brand { display: inline-flex; align-items: center; gap: 8px; font: 800 22px/1 var(--display); letter-spacing: -.03em; }
  .brand svg { width: 26px; height: 26px; color: var(--ink); }
  .preview { font-size: 13px; font-weight: 500; color: var(--ink-2); }
  main.wrap { display: grid; gap: 32px; padding: 48px 0 96px; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .corner { flex: none; width: 22px; height: 22px; color: var(--accent); }
  .data { font-variant-numeric: tabular-nums; }

  /* Lookup card */
  .lookup { padding: clamp(24px, 4vw, 44px); background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); }
  .lookup-title { display: flex; align-items: flex-start; gap: 14px; }
  .lookup-title .corner { margin-top: .42em; }
  h1 { font: 800 clamp(34px, 4.6vw, 56px)/.98 var(--display); letter-spacing: -.035em; text-wrap: balance; }
  h1::after { content: "."; color: var(--accent); }
  .intro { max-width: 64ch; margin-top: 14px; color: var(--ink-2); }
  .search { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 8px 12px; max-width: 760px; margin-top: 28px; }
  .search .check { grid-column: 2; grid-row: 1; }
  .field { position: relative; min-width: 0; }
  .field svg { position: absolute; inset: 16px auto auto 16px; width: 20px; height: 20px; color: var(--ink-2); pointer-events: none; }
  input, select { display: block; width: 100%; min-width: 0; min-height: 52px; color: var(--ink); background: var(--bg); border: 1px solid var(--line-strong); border-radius: var(--radius); transition: border-color var(--dur-ui) var(--ease), background-color var(--dur-ui) var(--ease); }
  input { padding: 0 14px 0 46px; }
  input:focus-visible, select:focus-visible { background: var(--surface); }
  input[aria-invalid="true"] { border-color: var(--danger); box-shadow: inset 0 0 0 1px var(--danger); }
  input::placeholder { color: var(--ink-2); }
  select { padding-inline: 14px; }
  .check { min-height: 52px; padding: 0 22px; color: var(--on-accent); background: var(--accent); border: 1px solid var(--accent); border-radius: var(--radius); font-weight: 600; white-space: nowrap; transition: background-color var(--dur-ui) var(--ease), border-color var(--dur-ui) var(--ease), transform 120ms var(--ease); }
  .check:active { transform: translateY(1px); }
  .check:disabled { cursor: wait; opacity: .7; }
  .field-error { grid-column: 1 / -1; color: var(--danger); font-size: 14px; }
  .selection { max-width: 760px; margin-top: 18px; }
  .selection label { display: block; margin-bottom: 6px; font-size: 13px; font-weight: 500; color: var(--ink-2); }

  /* Result area */
  .result { display: grid; gap: 24px; min-width: 0; }
  .message { padding: 28px 32px; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); color: var(--ink-2); }
  .message h2 { margin-bottom: 6px; color: var(--ink); font-size: 22px; font-weight: 600; letter-spacing: -.01em; }
  .status { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--surface); color: var(--ink); font-size: 13px; font-weight: 600; line-height: 1.4; white-space: nowrap; }
  .status svg { width: 14px; height: 14px; color: var(--accent); }
  .certificate:not([data-state="valid"]) .status, .issuer-status:not([data-state="valid"]) { color: var(--danger); border-color: var(--danger); }
  .certificate:not([data-state="valid"]) .status svg { display: none; }
  .certificate { display: grid; gap: 24px; min-width: 0; }

  /* Result card: accent tint, orange top and right edges, offset ink frame on the left and bottom */
  .result-card { position: relative; isolation: isolate; min-width: 0; margin: 0 0 8px 8px; padding: clamp(22px, 4vw, 40px); background: var(--accent-tint); border: 1px solid; border-color: var(--accent) var(--accent) transparent transparent; border-radius: var(--radius); }
  .result-card::before { content: ""; position: absolute; z-index: -1; inset: 7px 7px -8px -8px; border: 1px solid; border-color: transparent transparent var(--ink) var(--ink); border-radius: var(--radius); pointer-events: none; }
  .certificate:not([data-state="valid"]) .result-card { background: var(--surface); border-color: var(--danger) var(--danger) transparent transparent; }
  .result-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 24px; }
  .result-title { display: flex; align-items: center; gap: 12px; font-size: 20px; font-weight: 600; letter-spacing: -.01em; }
  .result-title .corner { width: 18px; height: 18px; }
  .status-note { margin-top: 16px; color: var(--danger); font-size: 14px; overflow-wrap: anywhere; }
  .facts { display: grid; gap: 14px; margin-top: 28px; }
  .facts > div { display: grid; grid-template-columns: minmax(0, 132px) minmax(0, 1fr); gap: 2px 24px; align-items: baseline; }
  .facts dt { color: var(--ink-2); font-size: 14px; }
  .facts dd { min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
  .agent { font-size: 20px; font-weight: 650; line-height: 1.3; letter-spacing: -.01em; overflow-wrap: anywhere; }
  .agent.agent-id { font: 600 15px/1.45 var(--mono); letter-spacing: 0; }
  .wallet, .uid, .acceptor-address, .issuer-hero a { font: 500 13px/1.55 var(--mono); overflow-wrap: anywhere; }
  .chain { margin-top: 36px; }
  .chain h3 { font-size: 16px; font-weight: 600; }
  .chain-steps { margin: 12px 0 0; padding: 0; list-style: none; border-top: 1px solid var(--line-strong); }
  .chain-steps li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 16px; padding: 14px 0; border-bottom: 1px solid var(--line); }
  .step-number { display: inline-grid; place-items: center; width: 36px; height: 36px; border: 1px solid var(--ink); border-radius: 50%; background: var(--surface); color: var(--accent); font-weight: 600; font-variant-numeric: tabular-nums; }
  .step-name { min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
  .step-name a { color: var(--ink); text-decoration-color: var(--line-strong); }
  .step-state { font-size: 14px; font-weight: 500; color: var(--ink-2); white-space: nowrap; }
  .chain-steps li[data-state="ok"] .step-state { color: var(--ink); }
  .chain-steps li[data-state="error"] .step-number { border-color: var(--danger); color: var(--danger); }
  .chain-steps li[data-state="error"] .step-state { color: var(--danger); }
  .chain-steps li[data-state="unverified"] .step-number { border-style: dashed; border-color: var(--line-strong); color: var(--ink-2); }
  .chain-steps li[data-state="unverified"] :is(.step-name, .step-name a) { color: var(--ink-2); }
  .result-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 24px; margin-top: 28px; }
  .action { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; border: 1px solid var(--ink); border-radius: var(--radius); background: transparent; color: var(--ink); font-size: 14px; font-weight: 600; text-decoration: none; white-space: nowrap; transition: background-color var(--dur-ui) var(--ease), color var(--dur-ui) var(--ease); }
  .action svg { width: 16px; height: 16px; transition: transform var(--dur-ui) var(--ease); }
  .result-caption { font-size: 13px; color: var(--ink-2); }

  /* White cards: panels, evidence, issuer record */
  .panels { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); align-items: start; gap: 24px; }
  .panels > *, .evidence { min-width: 0; padding: clamp(22px, 3vw, 32px); background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); transition: border-color var(--dur-ui) var(--ease); }
  .heading-line { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 16px; }
  .heading-line :is(h2,h3) { font-size: 20px; font-weight: 600; line-height: 1.25; letter-spacing: -.01em; }
  .heading-line span { font-size: 13px; color: var(--ink-2); }
  .heading-line > *, .issuer-programme-meta > *, .issuer-agent > * { min-width: 0; overflow-wrap: anywhere; }
  .criteria-list { display: grid; grid-template-columns: minmax(0, 1.6fr) repeat(3, max-content) minmax(0, 1fr); margin: 16px 0 0; padding: 6px 0 0; list-style: none; border-top: 1px solid var(--line); }
  .criteria-list li { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; gap: 2px 0; align-items: baseline; padding: 10px 0; }
  .criterion { grid-column: 1; padding-inline-end: 12px; font-size: 15px; font-weight: 500; overflow-wrap: anywhere; }
  .criteria-list small { grid-column: 1; color: var(--ink-2); font-size: 13px; }
  .score { display: grid; grid-template-columns: subgrid; grid-column: 2 / 5; grid-row: 1; font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .score-value, .score-max { text-align: end; }
  .score-separator { padding-inline: .5ch; color: var(--ink-2); }
  .score-empty { grid-column: 2 / -1; grid-row: 1; color: var(--ink-2); font-size: 13px; }
  .programme-details { margin: 16px 0; padding: 18px 20px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--bg); }
  .programme-details h4 { margin: 0 0 6px; font-size: 15px; font-weight: 600; }
  .programme-details p { color: var(--ink-2); font-size: 15px; }
  .programme-details p + p { margin-top: 8px; }
  .programme-checks { margin: 12px 0 0; padding: 0; list-style: none; }
  .programme-checks li + li { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--line); }
  .programme-checks b { display: block; font-weight: 600; overflow-wrap: anywhere; }
  .programme-checks small { display: block; margin-top: 2px; color: var(--ink-2); font-size: 13px; font-variant-numeric: tabular-nums; }
  .assessment-sources { display: flex; flex-wrap: wrap; gap: 4px 18px; margin-top: 12px; }
  .assessment-sources a { display: inline-flex; align-items: center; gap: 4px; min-height: 36px; font-size: 14px; font-weight: 600; }
  .assessment-sources svg { width: 14px; height: 14px; }
  .activity-intro, .activity-empty { margin-top: 10px; color: var(--ink-2); font-size: 15px; }
  #work-history > a, .issuer-work-history a { display: inline-block; margin-top: 10px; font-size: 14px; font-weight: 600; }
  .disclosure { margin-top: 12px; min-width: 0; font-size: 14px; }
  .disclosure summary { width: fit-content; padding-block: 6px; color: var(--accent-text); font-weight: 600; cursor: pointer; transition: color var(--dur-ui) var(--ease); }
  .disclosure > p { margin-top: 8px; color: var(--ink-2); }
  pre { max-height: 280px; overflow: auto; margin: 8px 0 0; padding: 12px 14px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--bg); font: 12px/1.55 var(--mono); text-align: left; }
  .proof-fields { margin: 12px 0 0; }
  .proof-fields > div { display: grid; grid-template-columns: minmax(0, 160px) minmax(0, 1fr); gap: 2px 16px; padding-block: 6px; }
  .proof-fields dt, .evidence-caption { color: var(--ink-2); }
  .proof-fields dd { min-width: 0; font-weight: 500; overflow-wrap: anywhere; }
  .work-values dd { font-weight: 600; font-variant-numeric: tabular-nums; }
  .acceptor-label { margin-top: 18px; font-size: 13px; font-weight: 600; color: var(--ink-2); }
  .acceptor-address { margin-top: 6px; }
  .issuer-work-history { min-width: 0; margin: 16px 0; padding: 18px 20px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--bg); }
  .issuer-work-history h4 { margin: 0; font-size: 15px; font-weight: 600; }
  .evidence-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 24px; }
  .evidence-label { display: block; margin-bottom: 4px; font-size: 13px; font-weight: 500; color: var(--ink-2); }
  .uid { color: var(--ink); }
  .source-links { display: flex; flex-wrap: wrap; gap: 6px 18px; }
  .source-links a { font-size: 14px; font-weight: 600; }
  .evidence-caption { margin-top: 8px; font-size: 13px; }
  .reassessment { padding-top: 8px; }
  .reassessment summary { min-height: 44px; align-content: center; }
  .reassessment label { display: block; margin-top: 12px; font-weight: 600; }
  .reassessment input { min-height: 0; margin-top: 6px; padding: 10px 12px; }
  .reassessment .check { min-height: 44px; margin: 12px 8px 4px 0; }
  .reassessment p, .reassessment dl { margin-block: 8px; }
  .reassessment code, .reassessment dd, #reassessment-message { overflow-wrap: anywhere; }
  .reassessment dd { font-family: var(--mono); font-size: 13px; }
  .reassessment [role="alert"] { color: var(--danger); }

  .issuer-record { min-width: 0; overflow: hidden; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); }
  .issuer-hero { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 12px 24px; padding: clamp(22px, 4vw, 40px); border-bottom: 1px solid var(--line); }
  .issuer-hero h2 { font-size: clamp(26px, 3.6vw, 36px); font-weight: 700; line-height: 1.1; letter-spacing: -.02em; overflow-wrap: anywhere; }
  .issuer-hero a { display: inline-block; margin-top: 10px; }
  .issuer-body { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: dense; gap: 32px; padding: clamp(22px, 4vw, 40px); }
  .issuer-body > section { min-width: 0; }
  .issuer-body .issuer-issued { grid-column: 1 / -1; }
  .issuer-body h3 { margin-bottom: 12px; font-size: 18px; font-weight: 600; letter-spacing: -.01em; }
  .issuer-body dl { display: grid; grid-template-columns: minmax(0, max-content) minmax(0, 1fr); gap: 8px 24px; }
  .issuer-body dt, .issuer-count, .issuer-secondary, .issuer-empty { color: var(--ink-2); }
  .issuer-body dd { min-width: 0; font-weight: 500; overflow-wrap: anywhere; }
  .issuer-body .issuer-work-history dl { display: block; }
  .issuer-count { margin-bottom: 14px; font-variant-numeric: tabular-nums; }
  .accreditation-intro { max-width: 52ch; margin-bottom: 16px; color: var(--ink-2); }
  .issuer-programme { border: 1px solid var(--line); border-radius: var(--radius); transition: border-color var(--dur-ui) var(--ease); }
  .issuer-programme + .issuer-programme { margin-top: 12px; }
  .issuer-programme summary { padding: 16px 20px; cursor: pointer; font-weight: 600; overflow-wrap: anywhere; }
  .issuer-programme-body { padding: 0 20px 18px; }
  .issuer-programme-meta, .issuer-agent { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; }
  .issuer-programme-meta { margin-bottom: 4px; font-size: 14px; }
  .issuer-agent-list { margin: 0; padding: 0; list-style: none; }
  .issuer-agent { padding: 10px 0; border-top: 1px solid var(--line); font-size: 14px; }
  .issuer-agent button, .issuer-back { padding: 4px 0; border: 0; background: transparent; color: var(--accent-text); font-weight: 600; text-align: left; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; overflow-wrap: anywhere; transition: color var(--dur-ui) var(--ease); }
  .issuer-back { justify-self: start; }
  .issuer-status { align-self: start; justify-self: start; }

  @media (hover: hover) and (pointer: fine) {
    a:hover, .issuer-agent button:hover, .issuer-back:hover { color: var(--ink); text-decoration-thickness: 2px; }
    .check:hover:not(:disabled) { background: var(--accent-hover); border-color: var(--accent-hover); }
    input:hover, select:hover { border-color: var(--ink); }
    .action:hover { background: var(--ink); color: var(--bg); }
    .action:hover svg { transform: translate(2px, -2px); }
    .disclosure summary:hover { color: var(--ink); }
    .panels > :hover, .evidence:hover, .issuer-programme:hover { border-color: var(--line-strong); }
  }
  @media (prefers-reduced-motion: no-preference) {
    .issuer-record:not([hidden]), .certificate:not([hidden]) { animation: result-enter .2s var(--ease) both; }
    @keyframes result-enter { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { transition: none !important; animation: none !important; }
  }
  @media (max-width: 860px) {
    .panels { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 620px) {
    .wrap { width: calc(100% - 32px); }
    main.wrap { gap: 24px; padding-top: 24px; }
    .search { grid-template-columns: minmax(0, 1fr); }
    .search .check { grid-column: auto; grid-row: auto; }
    .issuer-hero, .issuer-body { grid-template-columns: minmax(0, 1fr); }
    .facts > div, .proof-fields > div { grid-template-columns: minmax(0, 1fr); }
    .work-values > div { grid-template-columns: minmax(0, 1fr) auto; }
    .work-values dd { text-align: end; }
    .chain-steps li { grid-template-columns: auto minmax(0, 1fr); row-gap: 2px; }
    .step-number { grid-row: span 2; }
    .step-state { grid-column: 2; }
    .message { padding: 22px; }
  }
</style>
</head>
<body>
<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" aria-hidden="true" style="position:absolute">
  <symbol id="brand-mark" viewBox="0 0 96 96">
    <path fill="currentColor" d="M28 12 H64 A12 12 0 0 1 76 24 V44 H68 V24 Q68 18 64 18 H28 A3 3 0 0 1 28 12Z M4 28 Q4 24 8 24 Q12 24 12 28 V68 Q12 74 16 74 H56 A3 3 0 0 1 56 80 H16 A12 12 0 0 1 4 68Z M4 8 L20 15 4 22Z M66 44 H80 L72 56Z"/>
    <path fill="none" stroke="currentColor" stroke-width="6" stroke-linejoin="round" d="M28 51 20 46 33 38 40 24 47 38 60 46 47 54 40 68 35 59"/>
    <g transform="translate(-4 0)"><g transform="rotate(-15 80 72)"><path fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" d="M73.6 82.1 72 90 76 88 79 92 80.1 83.3 M81.4 82.9 84 91 87 87 91 88 88.2 81.2 M80 60 C83 60 83 62 86 62 S90 63 90 66 S92 69 92 72 S90 75 90 78 S88 82 85 82 S83 84 80 84 S77 82 74 82 S70 81 70 78 S68 75 68 72 S70 69 70 66 S72 62 74 62 S77 60 80 60Z"/></g><path fill="currentColor" d="M80 65 Q82 70 87 72 Q82 74 80 79 Q78 74 73 72 Q78 70 80 65Z"/></g>
  </symbol>
  <symbol id="icon-search" viewBox="0 0 20 20"><path d="m14 14 4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="8.5" cy="8.5" r="5.7" fill="none" stroke="currentColor" stroke-width="1.7"/></symbol>
  <symbol id="icon-check" viewBox="0 0 20 20"><path d="m4 10 4 4 8-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
  <symbol id="icon-corner" viewBox="0 0 20 20"><path d="M3 17V6a3 3 0 0 1 3-3h11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></symbol>
  <symbol id="icon-external" viewBox="0 0 20 20"><path d="M7 13 15 5 M8 5h7v7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></symbol>
</svg>
<header class="top">
  <div class="wrap">
    <span class="brand"><svg aria-hidden="true"><use href="#brand-mark"></use></svg>Licensr</span>
    <span class="preview">Certificate verification</span>
  </div>
</header>
<main class="wrap" data-screen-label="Verify a certificate">
  <section class="lookup" aria-labelledby="page-title">
    <div class="lookup-title"><svg class="corner" aria-hidden="true"><use href="#icon-corner"></use></svg><h1 id="page-title">Verify a certificate</h1></div>
    <p class="intro">Look up an agent certificate or issuer accreditation by ENS name. You can also search for an agent by wallet address.</p>
    <form class="search" id="lookup" novalidate>
      <label for="query" class="sr-only">ENS name or wallet address</label>
      <div class="field">
        <svg aria-hidden="true"><use href="#icon-search"></use></svg>
        <input id="query" name="query" placeholder="agent.licensr.eth or 0x…" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="field-error">
      </div>
      <p id="field-error" class="field-error" hidden></p>
      <button type="submit" class="check" id="check">Verify certificate</button>
    </form>
    <div class="selection" id="selection" hidden>
      <label for="certificate-select" id="selection-label">Wallet certificates</label>
      <select id="certificate-select"></select>
    </div>
  </section>
  <section class="result" id="result" aria-label="Verification result" aria-busy="false">
    <button class="issuer-back" id="issuer-back" type="button" hidden>Back to issuer</button>
    <section id="message" class="message" hidden>
      <h2 id="message-title"></h2>
      <p id="message-text"></p>
    </section>
    <article class="issuer-record" id="issuer-record" aria-labelledby="issuer-name" hidden>
      <header class="issuer-hero">
        <div><h2 id="issuer-name"></h2><a id="issuer-wallet" target="_blank" rel="noopener noreferrer"></a></div>
        <span class="status issuer-status" id="issuer-status"></span>
      </header>
      <div class="issuer-body">
        <section aria-labelledby="issuer-accreditation-heading">
          <h3 id="issuer-accreditation-heading">Issuer accreditation</h3>
          <p class="accreditation-intro">This record shows the scope for which Licensr accredited the issuer. Each Master Certificate defines the programme and the criteria agents must meet.</p>
          <dl>
            <dt>Scope</dt><dd id="issuer-scope"></dd>
            <dt>Methodology</dt><dd id="issuer-method"></dd>
            <dt>Issued</dt><dd id="issuer-issued-at"></dd>
            <dt>Expires</dt><dd id="issuer-expires"></dd>
          </dl>
        </section>
        <section aria-labelledby="issuer-sources-heading">
          <h3 id="issuer-sources-heading">Source</h3>
          <a id="issuer-accreditation-eas" target="_blank" rel="noopener noreferrer">Open accreditation in Base EAS</a>
        </section>
        <section class="issuer-issued" aria-labelledby="issuer-issued-heading">
          <h3 id="issuer-issued-heading">Issued certificates</h3>
          <p class="issuer-count" id="issuer-count"></p>
          <div id="issuer-programmes"></div>
        </section>
      </div>
    </article>
    <article class="certificate" id="certificate" data-state="valid" aria-labelledby="agent-name" hidden>
      <div class="result-card">
        <div class="result-head">
          <p class="result-title"><svg class="corner" aria-hidden="true"><use href="#icon-corner"></use></svg>Agent certificate</p>
          <span class="status"><svg aria-hidden="true"><use href="#icon-check"></use></svg><span id="certificate-status"></span></span>
        </div>
        <p class="status-note" id="status-note" hidden></p>
        <dl class="facts">
          <div><dt>Agent</dt><dd><h2 class="agent" id="agent-name"></h2></dd></div>
          <div><dt>Scope</dt><dd id="scope"></dd></div>
          <div><dt>Issuer</dt><dd><a id="issuer" target="_blank" rel="noopener noreferrer"></a><span id="issuer-unknown" hidden>Unavailable</span></dd></div>
          <div><dt>Issued</dt><dd class="data" id="issued"></dd></div>
          <div><dt>Expires</dt><dd class="data" id="expires"></dd></div>
          <div><dt>Wallet</dt><dd><code class="wallet" id="agent-wallet"></code></dd></div>
        </dl>
        <section class="chain" aria-labelledby="chain-heading">
          <h3 id="chain-heading">Certificate chain</h3>
          <ol class="chain-steps" id="chain-steps" role="list"></ol>
        </section>
        <div class="result-foot">
          <a id="eas-link" class="action" target="_blank" rel="noopener noreferrer">Open in EAS <svg aria-hidden="true"><use href="#icon-external"></use></svg></a>
          <span class="result-caption">Base mainnet · Ethereum Attestation Service</span>
        </div>
      </div>
      <div class="panels">
        <section class="criteria" aria-labelledby="criteria-heading">
          <div class="heading-line"><h3 id="criteria-heading">Assessment results</h3><span id="assessment"></span></div>
          <ul class="criteria-list" id="criteria" role="list"></ul>
          <div id="certificate-programme"></div>
          <div class="assessment-sources" role="group" aria-label="Assessment sources">
            <a id="criteria-source" target="_blank" rel="noopener noreferrer">Master Certificate <svg aria-hidden="true"><use href="#icon-external"></use></svg></a>
            <a id="results-source" target="_blank" rel="noopener noreferrer">Agent Certificate <svg aria-hidden="true"><use href="#icon-external"></use></svg></a>
          </div>
          <details class="disclosure">
            <summary>View assessment JSON</summary>
            <pre id="assessment-json" tabindex="0" aria-label="Assessment criteria and results JSON"></pre>
          </details>
        </section>
        <section class="activity" aria-labelledby="activity-heading">
          <div class="heading-line"><h3 id="activity-heading">Work history</h3></div>
          <div id="work-history"></div><details class="disclosure" id="how-to-verify-work"><summary>How to verify</summary><p>Find Receipt Batch records in EAS using the Receipt Batch schema and Licensr as attester. Download each epoch file using dataUri and check its dataHash. Verify acceptor signatures, rebuild the Merkle roots and compare them with EAS. Recount receipts through upToEpoch and compare the totals with Stats.</p><p>Each receipt requires an allowlisted acceptor signature, so Licensr cannot inflate the count. The acceptor can check its inclusion proof, so Licensr cannot silently omit a receipt. The receipt proves the acceptor’s statement, not the agent’s participation. An acceptor alone or with an agent can create extra receipts; the allowlist and per-acceptor breakdown reduce this risk.</p></details>
        </section>
      </div>
      <footer class="evidence">
        <div class="evidence-bar">
          <div><span class="evidence-label">Certificate UID</span><p class="uid" id="certificate-uid"></p></div>
          <div class="source-links">
            <a hidden id="accreditation-link" target="_blank" rel="noopener noreferrer">Issuer accreditation</a>
            <a hidden id="tx-link" target="_blank" rel="noopener noreferrer">Issuance transaction</a>
          </div>
        </div>
        <details class="disclosure">
          <summary>Certificate fields and sources</summary>
          <p>This certificate covers the version shown below. Changes to code or settings in its manifest require a new assessment.</p>
          <dl id="proof-fields" class="proof-fields"></dl>
        </details>
        <details class="disclosure reassessment" id="reassessment" hidden>
          <summary>Reassess a changed version</summary>
          <div id="reassessment-profile"></div>
          <form id="reassessment-form">
            <label for="reassessment-file">New agent manifest (JSON)</label>
            <input type="file" id="reassessment-file" accept=".json" required aria-describedby="reassessment-message reassessment-error">
            <button type="submit" class="check" id="reassessment-preview">Compare versions</button>
            <button type="button" class="check" id="reassessment-start" hidden>Sign and start free assessment</button>
            <button type="button" class="check" id="reassessment-refresh" hidden>Check run result</button>
          </form>
          <p id="reassessment-error" role="alert"></p>
          <p id="reassessment-message" role="status"></p>
          <dl id="reassessment-digests" hidden>
            <dt>Certified version</dt><dd id="reassessment-old"></dd>
            <dt>Submitted version</dt><dd id="reassessment-new"></dd>
          </dl>
          <pre id="reassessment-result" tabindex="0" aria-label="Reassessment report" hidden></pre>
        </details>
      </footer>
    </article>
  </section>
  <span id="announcer" class="sr-only" role="status"></span>
</main>
<template id="criterion-template">
  <li>
    <b class="criterion"></b>
    <span class="score">
      <span class="score-value"></span><span class="score-separator">/</span><span class="score-max"></span>
    </span>
    <span class="score-empty" hidden>Not recorded</span>
    <small></small>
  </li>
</template>
<script>
  const byId = (id) => document.getElementById(id);
  const certificate = byId("certificate");
  const issuerRecord = byId("issuer-record");
  const issuerBack = byId("issuer-back");
  const message = byId("message");
  const statusNote = byId("status-note");
  const query = byId("query");
  const selection = byId("selection");
  const selector = byId("certificate-select");
  const submit = byId("check");
  const announcer = byId("announcer");
  const reassessment = byId("reassessment");
  const reassessmentFile = byId("reassessment-file");
  const reassessmentStatus = byId("reassessment-message");
  const reassessmentError = byId("reassessment-error");
  const startRun = byId("reassessment-start");
  const refreshRun = byId("reassessment-refresh");
  const isAddress = (value) => typeof value === "string" && /^0x[0-9a-f]{40}$/i.test(value);
  const isHash = (value) => typeof value === "string" && /^0x[0-9a-f]{64}$/i.test(value);
  const eas = (uid) => isHash(uid) ? "https://base.easscan.org/attestation/view/" + uid : null;
  const baseAddress = (address) => isAddress(address) ? "https://basescan.org/address/" + address : null;
  const date = (unixTime) => new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC"
  }).format(unixTime * 1000);
  const labels = {
    valid: "Valid", revoked: "Revoked", expired: "Expired", out_of_scope: "Out of scope",
    invalid_chain: "Invalid certificate chain", name_mismatch: "ENS records do not match"
  };
  let request;
  let application;

  function setLink(id, href, label) {
    const link = byId(id);
    link.hidden = !href;
    if (href) link.href = href;
    else link.removeAttribute("href");
    if (label !== undefined) link.textContent = label;
  }

  function showMessage(title, description) {
    application = undefined;
    certificate.hidden = true;
    issuerRecord.hidden = true;
    message.hidden = false;
    byId("message-title").textContent = title;
    byId("message-text").textContent = description;
    announcer.textContent = title;
  }

  async function getJson(path, signal) {
    const response = await fetch(path, { signal });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error("Lookup failed"), { status: response.status, code: data.error?.code });
    return data;
  }

  async function postReassessment(path, data) {
    const response = await fetch(path, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data)
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error?.message || "Reassessment is temporarily unavailable.");
    return body;
  }

  function clearReassessment() {
    startRun.hidden = refreshRun.hidden = byId("reassessment-digests").hidden = byId("reassessment-result").hidden = true;
    reassessmentStatus.textContent = reassessmentError.textContent = "";
    reassessmentFile.removeAttribute("aria-invalid");
  }

  function resetReassessment(record) {
    reassessment.open = false;
    reassessment.hidden = !isHash(record.chain.agent.uid) || record.status === "invalid_chain" || record.status === "name_mismatch";
    application = { path: "/certificates/" + record.chain.agent.uid + "/reassessment" };
    byId("reassessment-form").reset();
    byId("reassessment-profile").replaceChildren();
    clearReassessment();
  }

  reassessment.addEventListener("toggle", async () => {
    const current = application;
    if (!reassessment.open || !current || current.profile) return;
    const container = byId("reassessment-profile");
    container.textContent = "Loading the issuer’s manifest profile…";
    try {
      const data = await postReassessment(current.path + "/preview", {});
      if (application !== current) return;
      current.profile = true;
      const link = document.createElement("a");
      link.download = "profile.json";
      link.href = "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data.profile, null, 2));
      link.textContent = "Download the issuer’s manifest profile";
      const instructions = document.createElement("p");
      const command = document.createElement("code");
      command.textContent = data.generator;
      instructions.append("Generate the manifest from the changed deployment using ", command, ".");
      container.replaceChildren(link, instructions);
      if (data.reason && !current.preview) reassessmentStatus.textContent = data.reason;
    } catch (error) {
      if (application === current) container.textContent = error.message;
    }
  });

  reassessmentFile.addEventListener("change", () => {
    if (!application) return;
    application = { path: application.path, profile: application.profile };
    clearReassessment();
  });

  byId("reassessment-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const current = application;
    const file = reassessmentFile.files[0];
    if (!current || !file) return;
    const button = byId("reassessment-preview");
    clearReassessment();
    button.disabled = true;
    reassessmentStatus.textContent = "Comparing versions…";
    try {
      if (file.size > 128_000) throw new Error("Choose a manifest smaller than 128 KB.");
      const manifest = JSON.parse(await file.text());
      const data = await postReassessment(current.path + "/preview", { manifest });
      if (application !== current) return;
      current.preview = data;
      current.manifest = manifest;
      byId("reassessment-old").textContent = data.previousCodeDigest;
      byId("reassessment-new").textContent = data.newCodeDigest;
      byId("reassessment-digests").hidden = false;
      reassessmentStatus.textContent = data.reason || "Free assessment · " + data.assessmentId + " v" + data.assessmentVersion +
        " · Criteria: " + data.criteria.map(({ key, title }) => title || key).join(", ") +
        ". The existing certificate covers the previous version.";
      startRun.hidden = !data.start;
    } catch (error) {
      if (application !== current) return;
      reassessmentFile.setAttribute("aria-invalid", "true");
      reassessmentStatus.textContent = "";
      reassessmentError.textContent = error instanceof SyntaxError ? "Choose a valid JSON manifest." : error.message;
      reassessmentFile.focus();
    } finally {
      button.disabled = false;
    }
  });

  async function signReassessment(owner, typedData) {
    if (!window.ethereum?.request) throw new Error("Open this page with an Ethereum wallet on Base to sign.");
    const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
    const account = accounts.find((address) => address.toLowerCase() === owner.toLowerCase());
    if (!account) throw new Error("Connect the wallet shown on the certificate.");
    return window.ethereum.request({ method: "eth_signTypedData_v4", params: [account, JSON.stringify(typedData)] });
  }

  function renderRun(current, { run, report }) {
    current.run = run;
    const outcomes = {
      passed: "Assessment passed. Send the report to the issuer to request a new certificate.",
      failed: "Assessment failed. The report shows which criteria failed.",
      insufficient_evidence: "The assessment received insufficient evidence. The report shows what is missing."
    };
    reassessmentStatus.textContent = report ? outcomes[report.outcome] : "Assessment started. Use this run ID to retrieve tasks with the agent: " + run.id;
    refreshRun.hidden = !!report;
    startRun.hidden = true;
    const result = byId("reassessment-result");
    result.hidden = !report;
    result.textContent = report ? JSON.stringify(report, null, 2) : "";
  }

  startRun.addEventListener("click", async () => {
    const current = application;
    if (!current?.preview?.start) return;
    startRun.disabled = true;
    reassessmentError.textContent = "";
    try {
      const fresh = await postReassessment(current.path + "/preview", { manifest: current.manifest });
      if (!fresh.start) throw new Error(fresh.reason || "This assessment is unavailable.");
      const signature = await signReassessment(fresh.owner, fresh.start);
      if (application !== current) return;
      const run = await postReassessment(current.path + "/start", { manifest: current.manifest, deadline: fresh.start.message.deadline, signature });
      if (application === current) renderRun(current, run);
    } catch (error) {
      if (application === current) reassessmentError.textContent = error.code === 4001 ? "Wallet signature cancelled." : error.message;
    } finally {
      startRun.disabled = false;
    }
  });

  refreshRun.addEventListener("click", async () => {
    const current = application;
    if (!current?.run) return;
    refreshRun.disabled = true;
    reassessmentError.textContent = "";
    try {
      const path = "/reassessments/" + current.run.id;
      const typedData = await getJson(path + "/read-challenge");
      const signature = await signReassessment(current.run.owner, typedData);
      if (application !== current) return;
      const run = await postReassessment(path + "/read", { deadline: typedData.message.deadline, signature });
      if (application === current) renderRun(current, run);
    } catch (error) {
      if (application === current) reassessmentError.textContent = error.code === 4001 ? "Wallet signature cancelled." : error.message;
    } finally {
      refreshRun.disabled = false;
    }
  });

  function renderAssessment(record) {
    const criteria = record.assessment?.criteria;
    const results = record.agent?.results;
    const programme = record.assessment?.programme;
    byId("certificate-programme").replaceChildren(...(programme ? [programmeDetails(programme, criteria, false)] : []));
    setLink("criteria-source", eas(record.chain.master?.uid));
    setLink("results-source", eas(record.chain.agent?.uid));
    byId("assessment-json").textContent = JSON.stringify({ criteria: criteria ?? null, results: results ?? null }, null, 2);
    if (!Array.isArray(criteria) || !results || typeof results !== "object" || Array.isArray(results)) {
      const row = document.createElement("li");
      row.textContent = "Assessment data unavailable.";
      byId("criteria").replaceChildren(row);
      return;
    }
    const entries = new Map(criteria.filter((criterion) => typeof criterion?.key === "string")
      .map((criterion) => [criterion.key, criterion]));
    const keys = [...new Set([...entries.keys(), ...Object.keys(results)])];
    byId("criteria").replaceChildren(...keys.map((key) => {
      const criterion = entries.get(key);
      const score = Object.hasOwn(results, key) ? results[key] : null;
      const row = byId("criterion-template").content.firstElementChild.cloneNode(true);
      row.querySelector("b").textContent = criterion?.title || key;
      const hasScore = typeof score === "number";
      const hasMaximum = hasScore && typeof criterion?.max === "number";
      row.querySelector(".score").hidden = !hasScore;
      row.querySelector(".score-empty").hidden = hasScore;
      row.querySelector(".score-value").textContent = hasScore ? String(score) : "";
      row.querySelector(".score-separator").hidden = !hasMaximum;
      const max = row.querySelector(".score-max");
      max.hidden = !hasMaximum;
      max.textContent = hasMaximum ? String(criterion.max) : "";
      const min = row.querySelector("small");
      min.hidden = typeof criterion?.min !== "number";
      min.textContent = min.hidden ? "" : "Minimum " + criterion.min;
      return row;
    }));
  }

  function renderProof(record) {
    const { agent, accreditation, master } = record.chain;
    const fields = [
      ["Agent ID", record.agent?.agentId, eas(agent.uid)],
      ["Presentation key", record.agent?.presentationKey, eas(agent.uid)],
      ["Issuer address", record.issuer, baseAddress(record.issuer)],
      ["Issuer accreditation", accreditation?.uid, eas(accreditation?.uid)],
      ["Master Certificate", master?.uid, eas(master?.uid)],
      ["Scope", record.scope, eas(master?.uid)],
      ["Assessment hash", record.assessment?.hash, eas(master?.uid)],
      ["Agent version hash", record.agent?.codeDigest, eas(agent.uid)],
      ["Agent manifest", record.agent?.manifestMatches === true && isHash(record.agent.codeDigest) ? "Download verified JSON" : null,
        isHash(record.agent?.codeDigest) ? "/manifests/" + record.agent.codeDigest : null],
      ["Report hash", agent.reportHash, eas(agent.uid)]
    ];
    byId("proof-fields").replaceChildren(...fields.filter(([, value]) => value).map(([label, value, href]) => {
      const row = document.createElement("div");
      const name = document.createElement("dt");
      const data = document.createElement("dd");
      name.textContent = label;
      if (href) {
        const link = document.createElement("a");
        link.textContent = value;
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        data.append(link);
      } else data.textContent = value;
      row.append(name, data);
      return row;
    }));
  }

  const chainSteps = [["accreditation", "Issuer accreditation"], ["master", "Master Certificate"], ["agent", "Agent Certificate"]];
  const linkStates = { revoked: "Revoked", expired: "Expired", out_of_scope: "Out of scope", invalid_chain: "Invalid" };

  // Each link's state comes only from its own data and the record status, so a confirmed
  // problem on any link stays visible. Order: Missing, Invalid (failedLink of invalid_chain),
  // Revoked, Expired (own term, read only for non-valid results), the failedLink status.
  // A link with no own problem is "In force" only when the whole result is valid; otherwise it
  // is "Unverified" (the check stopped, or name_mismatch replaced the chain status).
  function chainStates(record, now) {
    return chainSteps.map(([key, title]) => {
      const link = record.chain?.[key] || null;
      const failed = record.failedLink === key;
      let state;
      if (!link) state = "Missing";
      else if (failed && record.status === "invalid_chain") state = "Invalid";
      else if (link.revokedAt > 0) state = "Revoked";
      else if (record.status !== "valid" && link.expiresAt > 0 && link.expiresAt <= now) state = "Expired";
      else if (failed) state = linkStates[record.status] || "Invalid";
      else state = record.status === "valid" ? "In force" : "Unverified";
      const tone = state === "In force" ? "ok" : state === "Unverified" ? "unverified" : "error";
      return { title, state, tone, uid: link?.uid ?? null };
    });
  }

  function renderChain(record) {
    byId("chain-steps").replaceChildren(...chainStates(record, Date.now() / 1000).map(({ title, state, tone, uid }, index) => {
      const row = element("li");
      row.setAttribute("role", "listitem");
      row.dataset.state = tone;
      const number = element("span", String(index + 1), "step-number");
      number.setAttribute("aria-hidden", "true");
      const name = element("span", undefined, "step-name");
      const href = eas(uid);
      if (href) {
        const anchor = element("a", title);
        anchor.href = href;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        name.append(anchor);
      } else name.textContent = title;
      row.append(number, name, element("span", state, "step-state"));
      return row;
    }));
  }

  function showCertificate(record) {
    const { agent, accreditation } = record.chain;
    const identity = record.name || record.agent?.agentId || "Agent certificate";
    const status = labels[record.status] || "Unknown";
    message.hidden = true;
    issuerRecord.hidden = true;
    certificate.hidden = false;
    certificate.dataset.state = record.status;
    byId("agent-name").textContent = identity;
    byId("agent-name").classList.toggle("agent-id", !record.name && Boolean(record.agent?.agentId));
    byId("agent-wallet").textContent = record.agent?.presentationKey ?? "";
    byId("certificate-status").textContent = status;
    statusNote.hidden = !record.reason;
    statusNote.textContent = record.reason ?? "";
    const issuerName = record.status === "name_mismatch" || record.status === "invalid_chain" ? null : record.issuerName;
    setLink("issuer", baseAddress(record.issuer), issuerName || record.issuer || "");
    byId("issuer-unknown").hidden = !!baseAddress(record.issuer);
    byId("scope").textContent = record.scope || "Unavailable";
    byId("issued").textContent = agent.issuedAt ? date(agent.issuedAt) : "Unavailable";
    byId("expires").textContent = agent.expiresAt ? date(agent.expiresAt) : "No expiration";
    byId("assessment").textContent = record.assessment
      ? (record.assessment.programme?.title || record.assessment.id) + " · v" + record.assessment.version : "";
    byId("certificate-uid").textContent = agent.uid;
    setLink("eas-link", eas(agent.uid));
    setLink("accreditation-link", eas(accreditation?.uid));
    setLink("tx-link", isHash(agent.txHash) ? "https://basescan.org/tx/" + agent.txHash : null);
    renderWorkHistory(byId("work-history"), record.workHistory, false);
    renderChain(record);
    renderAssessment(record);
    renderProof(record);
    resetReassessment(record);
    announcer.textContent = identity + ". Certificate status: " + status;
  }

  function element(tag, content, className) {
    const node = document.createElement(tag);
    if (content !== undefined) node.textContent = content;
    if (className) node.className = className;
    return node;
  }

  function renderWorkHistory(target, history, master) {
    target.replaceChildren();
    if (history?.unavailable) { target.append(element("p", "Work history is temporarily unavailable", "activity-empty")); return; }
    const stats = history?.stats || {};
    const fields = master ? ["issued", "presented", "completed", "failed"] : ["presented", "completed", "failed"];
    const makeList = (values, keys) => {
      const list = element("dl", undefined, "proof-fields work-values");
      for (const key of keys) {
        const item = element("div");
        item.append(element("dt", key[0].toUpperCase() + key.slice(1)), element("dd", String(values[key] ?? 0)));
        list.append(item);
      }
      return list;
    };
    const list = makeList(stats, fields);
    if (!master && stats.upToEpoch != null) {
      const item = element("div");
      const time = new Date(stats.upToEpoch * 1000).toISOString().slice(11, 19);
      item.append(element("dt", "Up to epoch"), element("dd", date(stats.upToEpoch) + " · " + time + " UTC"));
      list.append(item);
    }
    target.append(list);
    const acceptors = Object.entries(stats.byAcceptor || {});
    if (!master && acceptors.length) target.append(element("p", "By acceptor", "acceptor-label"));
    if (!master) for (const [address, counts] of acceptors) {
      target.append(element("p", address, "acceptor-address"), makeList(counts, ["presented", "completed", "failed"]));
    }
    if (isHash(stats.statsUid)) { const link = element("a", master ? "Issuer Stats in EAS" : "Certificate Stats in EAS"); link.href = "https://base.easscan.org/attestation/view/" + stats.statsUid; link.target = "_blank"; link.rel = "noopener noreferrer"; target.append(link); }
  }

  function issuerLink(label, uid) {
    const href = eas(uid);
    if (!href) return element("span", label);
    const link = element("a", label);
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  }

  function issuerStatus(node, state) {
    node.dataset.state = state;
    node.textContent = labels[state] || "Unknown";
    return node;
  }

  const statusBadge = (state) => issuerStatus(element("span", undefined, "status issuer-status"), state);
  let currentIssuer;

  function programmeDetails(programme, criteria, showThresholds) {
    const section = element("section", undefined, "programme-details");
    section.append(element("h4", "Assessment programme"));
    if (programme?.description) section.append(element("p", programme.description));
    if (programme?.interface) section.append(element("p", programme.interface));
    if (programme?.scoring) section.append(element("p", programme.scoring));
    if (!programme) section.append(element("p", "Detailed methodology is unavailable here."));
    const checks = new Map((programme?.checks || []).map((check) => [check.key, check.pass]));
    const items = element("ul", undefined, "programme-checks");
    items.setAttribute("role", "list");
    for (const criterion of Array.isArray(criteria) ? criteria : []) {
      if (typeof criterion?.key !== "string") continue;
      const row = element("li");
      row.append(element("b", criterion.title || criterion.key));
      const pass = checks.get(criterion.key);
      if (pass) row.append(element("p", pass));
      const { min, max } = criterion;
      const minimum = typeof min === "number";
      const maximum = typeof max === "number";
      if (showThresholds && (minimum || maximum)) {
        const threshold = minimum && maximum && min === max ? "Required score " + min
          : [minimum ? "Minimum " + min : "", maximum ? "Maximum " + max : ""].filter(Boolean).join(" · ");
        row.append(element("small", threshold));
      }
      items.append(row);
    }
    if (items.childElementCount) section.append(items);
    return section;
  }

  function issuerProgramme(master, accreditation) {
    const group = element("details", undefined, "issuer-programme");
    group.open = true;
    const title = master.programme?.title || master.assessmentId;
    const heading = element("summary", title + " · v" + master.assessmentVersion + " (" + master.certificates.length + ")");
    const body = element("div", undefined, "issuer-programme-body");
    const meta = element("div", undefined, "issuer-programme-meta");
    meta.append(statusBadge(master.status), element("span", master.scope, "issuer-secondary"), issuerLink("Master Certificate in EAS", master.uid));
    if (master.accreditationUid !== accreditation.uid) meta.append(issuerLink("Accreditation in EAS", master.accreditationUid));
    body.append(meta, programmeDetails(master.programme, master.criteria, true));
    const work = element("section", undefined, "issuer-work-history"); work.append(element("h4", "Work history")); const workValues = element("div"); work.append(workValues); renderWorkHistory(workValues, master.workHistory, true); body.append(work);
    const items = element("ul", undefined, "issuer-agent-list");
    items.setAttribute("role", "list");
    for (const agent of master.certificates) {
      const row = element("li", undefined, "issuer-agent");
      const title = element("button", agent.tokenId ? "ERC-8004 agent #" + agent.tokenId : agent.agentId || agent.holder);
      title.type = "button";
      title.addEventListener("click", () => {
        issuerBack.hidden = false;
        issuerBack.focus();
        runLookup((signal) => byUid(agent.uid, signal));
      });
      row.append(title, element("span", agent.issuedAt ? date(agent.issuedAt) : "Date unavailable", "issuer-secondary"), statusBadge(agent.status));
      items.append(row);
    }
    body.append(master.certificates.length ? items : element("p", "No agent certificates issued under this Master Certificate.", "issuer-empty"));
    group.append(heading, body);
    return group;
  }

  function showIssuer(profile) {
    currentIssuer = profile;
    certificate.hidden = true;
    issuerBack.hidden = true;
    message.hidden = true;
    issuerRecord.hidden = false;
    const { accreditation, masterCertificates } = profile;
    byId("issuer-name").textContent = profile.name;
    setLink("issuer-wallet", baseAddress(profile.issuer), profile.issuer);
    setLink("issuer-accreditation-eas", eas(accreditation.uid));
    issuerStatus(byId("issuer-status"), accreditation.status);
    byId("issuer-scope").textContent = accreditation.scope;
    byId("issuer-method").textContent = accreditation.methodologyId;
    byId("issuer-issued-at").textContent = accreditation.issuedAt ? date(accreditation.issuedAt) : "Unavailable";
    byId("issuer-expires").textContent = accreditation.expiresAt ? date(accreditation.expiresAt) : "No expiration";
    const count = masterCertificates.reduce((total, master) => total + master.certificates.length, 0);
    const masterCount = masterCertificates.length;
    byId("issuer-count").textContent = masterCount + " Master " + (masterCount === 1 ? "Certificate" : "Certificates")
      + " · " + count + " Agent " + (count === 1 ? "Certificate" : "Certificates");
    const groups = masterCertificates.map((master) => issuerProgramme(master, accreditation));
    byId("issuer-programmes").replaceChildren(...(groups.length ? groups : [element("p", "No Master Certificates issued yet.", "issuer-empty")]));
    announcer.textContent = profile.name + ". Accreditation: " + (labels[accreditation.status] || "Unknown") + ". Agent certificates: " + count;
  }

  function showLookupError(error) {
    if (error.status === 404) showMessage("No certificate found", "Check the name or address and try again.");
    else if (error.status === 400) showMessage("Invalid ENS name", "Enter a Licensr ENS name or a wallet address.");
    else if (error.code === "issuer_name_mismatch") showMessage("Issuer accreditation could not be verified", "The ENS records do not match a trusted accreditation.");
    else showMessage("Verification temporarily unavailable", "Try again in a few seconds.");
  }

  async function runLookup(task) {
    request?.abort();
    const next = new AbortController();
    request = next;
    byId("result").setAttribute("aria-busy", "true");
    submit.disabled = true;
    submit.textContent = "Verifying…";
    showMessage("Verifying certificate", "Looking up the certificate and its issuer.");
    try {
      const result = await task(next.signal);
      if (next.signal.aborted || !result) return;
      if (Array.isArray(result.masterCertificates)) showIssuer(result);
      else showCertificate(result);
    } catch (error) {
      if (!next.signal.aborted) showLookupError(error);
    } finally {
      if (request === next) {
        byId("result").setAttribute("aria-busy", "false");
        submit.disabled = false;
        submit.textContent = "Verify certificate";
      }
    }
  }

  function byUid(uid, signal) {
    return getJson("/certificates/" + encodeURIComponent(uid) + "/verify?include=transaction", signal);
  }

  issuerBack.addEventListener("click", () => {
    request?.abort();
    if (!currentIssuer) return;
    showIssuer(currentIssuer);
    const heading = byId("issuer-name");
    heading.tabIndex = -1;
    heading.focus();
  });

  byId("lookup").addEventListener("submit", (event) => {
    event.preventDefault();
    const value = query.value.trim();
    const wallet = isAddress(value);
    selection.hidden = true;
    byId("field-error").hidden = true;
    query.removeAttribute("aria-invalid");
    if (!wallet && !/^\S+\.eth$/iu.test(value)) {
      query.setAttribute("aria-invalid", "true");
      byId("field-error").textContent = "Enter an ENS name or a full wallet address.";
      byId("field-error").hidden = false;
      query.focus();
      return;
    }
    currentIssuer = undefined;
    issuerBack.hidden = true;
    runLookup(async (signal) => {
      if (!wallet) {
        const path = "/names/" + encodeURIComponent(value);
        try {
          return await getJson(path + "/verify?include=transaction", signal);
        } catch (error) {
          if (error.code !== "name_not_found") throw error;
          return getJson(path + "/issuer", signal);
        }
      }

      const { certificates } = await getJson("/holders/" + encodeURIComponent(value.toLowerCase()) + "/certificates", signal);
      if (signal.aborted) return;
      if (!certificates.length) {
        showMessage("No certificates found", "No agent certificates were found for this wallet.");
        return;
      }
      selector.replaceChildren(...certificates.map(({ uid, issuedAt }) =>
        new Option(date(issuedAt) + " · " + uid.slice(0, 12) + "…", uid)
      ));
      selection.hidden = certificates.length < 2;
      return byUid(certificates[0].uid, signal);
    });
  });

  selector.addEventListener("change", () => runLookup((signal) => byUid(selector.value, signal)));
  query.addEventListener("input", () => {
    query.removeAttribute("aria-invalid");
    byId("field-error").hidden = true;
  });
</script>
</body>
</html>`;
