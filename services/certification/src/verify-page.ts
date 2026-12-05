export const verifyPage = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Certificate verification — Licensr</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400..800&display=swap" media="print" onload="this.media='all'">
<style>
  :root {
    color-scheme: light;
    --background: #f6f5f2;
    --paper: #fffefa;
    --ink: #171915;
    --muted: #575b52;
    --line: #e0dfd7;
    --accent: #a54119;
    --orange: #ff743b;
    --panel: #171a17;
    --white: #fffdf6;
    --green: #bde598;
    --red: #8d2929;
    --sans: Geist, system-ui, -apple-system, sans-serif;
    --mono: "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; background: radial-gradient(ellipse at 50% 0, #fbfaf5, transparent 580px), var(--background); color: var(--ink); font: 15px/1.5 var(--sans); }
  :where(button,input,select) { font: inherit; }
  button { cursor: pointer; }
  a { color: inherit; text-underline-offset: .24em; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
  :where(h1,h2,h3,p,dl,dd) { margin: 0; }
  .wrap { width: min(100% - 60px, 1112px); margin-inline: auto; }
  .top { border-bottom: 1px solid var(--line); background: #fdfcf8; }
  .top .wrap { display: flex; align-items: center; justify-content: space-between; gap: 18px; min-height: 59px; }
  .brand { display: inline-flex; align-items: center; gap: 8px; font-size: 23px; font-weight: 720; letter-spacing: -.07em; }
  .brand svg { width: 26px; height: 26px; color: var(--ink); }
  .preview { font-size: 12px; color: var(--muted); }
  main.wrap { padding-bottom: 58px; }
  .lookup { padding: 33px 0 21px; text-align: center; }
  h1 { max-width: 920px; margin-inline: auto; font-size: clamp(34px, 5.4vw, 63px); line-height: 1; font-weight: 620; letter-spacing: -.064em; text-wrap: balance; }
  .intro { margin-top: 11px; color: var(--muted); font-size: 15px; }
  .search { position: relative; display: grid; grid-template-columns: minmax(0,1fr) auto; max-width: 650px; margin: 21px auto 0; gap: 5px; padding: 5px; border: 1px solid #cdcec4; border-radius: 10px; background: var(--paper); box-shadow: 0 4px 12px #26271c08; }
  .search:focus-within { border-color: var(--accent); }
  .field { position: relative; min-width: 0; }
  .field svg { position: absolute; inset: 14px auto auto 12px; width: 18px; height: 18px; color: var(--muted); pointer-events: none; }
  input, select { display: block; width: 100%; min-width: 0; min-height: 45px; color: var(--ink); background: var(--paper); border: 0; border-radius: 6px; }
  input { padding: 0 8px 0 40px; }
  input:focus-visible { outline-offset: -1px; }
  input[aria-invalid="true"] { box-shadow: inset 0 0 0 1px var(--red); }
  input::placeholder { color: #64665e; }
  .check { padding: 0 15px; min-height: 45px; color: #fff; background: #222620; border: 1px solid #222620; border-radius: 6px; font-weight: 650; white-space: nowrap; }
  .check:hover { background: #3a4034; }
  .check:disabled { cursor: wait; opacity: .7; }
  .field-error { grid-column: 1 / -1; padding: 4px 8px; color: var(--red); font-size: 13px; text-align: left; }
  .selection { max-width: 650px; margin: 12px auto 0; text-align: left; }
  .selection label { display: block; margin-bottom: 5px; font-size: 12px; font-weight: 650; }
  select { border: 1px solid #cdcec4; padding-inline: 9px; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .result { min-width: 0; }
  .message { padding: 25px; border: 1px solid var(--line); border-radius: 12px; background: var(--paper); color: var(--muted); }
  .message h2 { margin-bottom: 5px; color: var(--ink); font-size: 22px; }
  .issuer-record { overflow: hidden; border: 1px solid var(--line); border-radius: 16px; background: var(--paper); }
  .issuer-hero { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 14px 24px; padding: clamp(20px, 4vw, 38px); color: var(--white); background: radial-gradient(ellipse at 100% 0, #553121, transparent 68%), var(--panel); }
  .issuer-hero h2 { font-size: clamp(28px, 5.2vw, 58px); font-weight: 620; line-height: 1.04; letter-spacing: -.06em; overflow-wrap: anywhere; }
  .issuer-hero a { display: inline-block; margin-top: 9px; color: #e4e0d3; font: 12px/1.55 var(--mono); overflow-wrap: anywhere; }
  .issuer-hero :focus-visible { outline-color: #ffb183; }
  .issuer-body { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: dense; gap: 22px; padding: clamp(20px, 4vw, 38px); }
  .issuer-body > section { min-width: 0; }
  .issuer-body .issuer-issued { grid-column: 1 / -1; }
  .issuer-body h3 { margin-bottom: 9px; font-size: 19px; letter-spacing: -.035em; }
  .issuer-body dl { display: grid; grid-template-columns: minmax(0, max-content) minmax(0, 1fr); gap: 7px 16px; }
  .issuer-body dt, .issuer-count, .issuer-secondary, .issuer-empty { color: var(--muted); }
  .issuer-body dd { overflow-wrap: anywhere; }
  .issuer-count { margin-bottom: 12px; }
  .issuer-programme { border: 1px solid var(--line); border-radius: 9px; }
  .issuer-programme + .issuer-programme { margin-top: 9px; }
  .issuer-programme summary { padding: 12px 15px; cursor: pointer; font-weight: 650; overflow-wrap: anywhere; }
  .issuer-programme summary:hover, .issuer-agent:hover { background: #f4f2ed; }
  .issuer-programme-body { padding: 0 15px 13px; }
  .issuer-programme-meta, .issuer-agent { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 15px; }
  .issuer-programme-meta { margin-bottom: 9px; }
  .issuer-agent-list { margin: 0; padding: 0; list-style: none; }
  .issuer-agent { padding: 9px 0; border-top: 1px solid var(--line); }
  .issuer-agent button, .issuer-back { padding: 4px 0; border: 0; background: transparent; color: var(--ink); font-weight: 640; text-align: left; text-decoration: underline; text-underline-offset: .24em; overflow-wrap: anywhere; }
  .issuer-back { margin-bottom: 10px; }
  .issuer-status { align-self: start; justify-self: start; white-space: nowrap; }
  .issuer-status:not([data-state="valid"]) { color: #5d201c; background: #ffd3cd; }
  .accreditation-intro { max-width: 47ch; margin-bottom: 14px; color: var(--muted); }
  .programme-details { margin: 12px 0; padding: 13px 15px; border: 1px solid var(--line); border-radius: 8px; background: #f7f5ef; }
  .programme-details h4 { margin: 0 0 4px; font-size: 14px; }
  .programme-details p + p { margin-top: 6px; }
  .programme-details p { color: var(--muted); }
  .programme-checks { list-style: none; margin: 10px 0 0; padding: 0; }
  .programme-checks li + li { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--line); }
  .programme-checks b { display: block; overflow-wrap: anywhere; }
  .programme-checks small { display: block; margin-top: 2px; color: var(--muted); }
  @media (max-width: 620px) {
    .issuer-hero, .issuer-body { grid-template-columns: minmax(0, 1fr); }
  }
  @media (prefers-reduced-motion: no-preference) {
    .issuer-record:not([hidden]) { animation: issuer-enter .22s ease-out both; }
    @keyframes issuer-enter { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } }
  }
  .certificate { min-width: 0; border: 1px solid #d8d9ce; border-radius: 16px; background: var(--paper); box-shadow: 0 14px 35px #2024160b; }
  .credential { position: relative; isolation: isolate; overflow: hidden; padding: 24px 28px 25px; border-radius: 15px 15px 0 0; color: var(--white); background: var(--panel); }
  .credential :focus-visible { outline-color: #ffb183; }
  .credential-art { position: absolute; z-index: -1; inset: 0; pointer-events: none; overflow: hidden; background: radial-gradient(ellipse at 91% 58%, #81432f 0, #41281e 32%, transparent 64%); }
  .credential-art::before { content: ""; position: absolute; inset: 0; opacity: .55; background: repeating-linear-gradient(105deg, transparent 0 9px, #ffaa7429 9px 10px, transparent 10px 21px); mask-image: linear-gradient(90deg, transparent 45%, #000 92%); }
  .orb { position: absolute; width: 380px; height: 264px; inset: -24px -22px auto auto; display: grid; place-items: center; }
  .orb::before, .orb::after { content: ""; position: absolute; width: 88%; height: 77%; border: 1px solid #ffa87586; border-radius: 50%; transform: rotate(-29deg); box-shadow: inset 0 0 30px #ee7e4330, 0 0 28px #ee7e4326; }
  .orb::after { width: 76%; height: 55%; transform: rotate(32deg); border-color: #e9906d6e; }
  .orb-glow { display: grid; place-items: center; width: 135px; aspect-ratio: 1; border: 1px solid #ffb18d9e; border-radius: 50%; background: radial-gradient(circle at 28% 22%, #f17f51, #8d442c 43%, #30221c 77%); box-shadow: inset 0 0 24px #ffaa716b, 0 0 34px #f572373a; transform: rotate(-9deg); }
  .orb-glow svg { width: 58px; height: 58px; color: #fff1de66; }
  .credential-heading { display: grid; grid-template-columns: minmax(0,1fr) auto; align-items: start; gap: 10px 24px; }
  .folio { display: flex; align-items: center; justify-content: flex-end; gap: 6px 12px; flex-wrap: wrap; justify-self: end; padding-top: 3px; }
  .folio-label { font-size: 13px; color: #eeeee5; font-weight: 590; }
  .network { display: inline-flex; gap: 6px; align-items: center; font-size: 12px; color: #dfdcd0; white-space: nowrap; }
  .network::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: #a7b5f6; }
  .status { display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 5px; font-size: 12px; font-weight: 690; color: #25351e; background: var(--green); }
  .status svg { width: 13px; height: 13px; }
  .certificate:not([data-state="valid"]) .status { color: #5d201c; background: #ffd3cd; }
  .certificate:not([data-state="valid"]) .status svg { display: none; }
  .certificate:not([data-state="valid"]) .credential-art { filter: saturate(.5); }
  .identity { position: relative; min-width: 0; container-type: inline-size; }
  .agent.agent-id { font: 620 min(26px, calc(100cqw / 44)) / 1.2 var(--mono); letter-spacing: -.02em; white-space: nowrap; overflow-wrap: normal; }
  .agent { max-width: 100%; font-size: clamp(31px, 5.5vw, 67px); line-height: 1.01; font-weight: 620; letter-spacing: -.067em; overflow-wrap: anywhere; }
  .wallet { display: block; margin-top: 8px; max-width: 100%; color: #e4e0d3; font: 12px/1.55 var(--mono); overflow-wrap: anywhere; }
  .status-note { margin-top: 9px; color: #ffd3c8; font-size: 13px; }
  .credential-meta { display: flex; align-items: end; justify-content: space-between; gap: 12px 22px; margin-top: 19px; }
  .metadata { display: grid; grid-template-columns: minmax(0, max-content) max-content max-content; gap: 5px 22px; }
  .metadata dt { font-size: 11px; color: #d5d1c4; }
  .metadata dd { margin-top: 2px; font-size: 13px; font-weight: 630; overflow-wrap: anywhere; }
  .metadata a { text-decoration-color: #b4a897; }
  .action { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 0 12px; min-height: 39px; border: 1px solid transparent; border-radius: 6px; font-weight: 650; font-size: 12px; color: var(--ink); background: #fff7e9; text-decoration: none; white-space: nowrap; }
  .action svg { width: 15px; height: 15px; }
  .action:hover { background: #ffe2c8; }
  .panels { display: grid; grid-template-columns: 7fr 5fr; grid-auto-flow: dense; align-items: stretch; }
  .panels > * { min-width: 0; padding: 21px 24px; }
  .activity { border-left: 1px solid var(--line); background: #f7f7f0; }
  .issuer-work-history { margin: 14px 0; padding: 14px; border: 1px solid var(--line); border-radius: 10px; background: #f7f7f0; min-width: 0; }
  .issuer-work-history dl { display: block; }
  .issuer-work-history h4 { margin: 0 0 4px; font-size: 14px; }
  .work-values { font-variant-numeric: tabular-nums; }
  .acceptor-address { font-family: var(--mono); overflow-wrap: anywhere; }
  .acceptor-label { margin-top: 12px; font-size: 13px; font-weight: 630; }
  .heading-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; justify-content: space-between; }
  .heading-line :is(h2,h3) { font-size: 20px; line-height: 1.18; letter-spacing: -.047em; font-weight: 650; }
  .heading-line span { font-size: 12px; color: var(--muted); }
  .criteria-list { list-style: none; margin: 0; padding: 0; }
  .criteria-list { display: grid; grid-template-columns: minmax(0, 1.6fr) repeat(3, max-content) minmax(0, 1fr); margin-top: 8px; }
  .criteria-list li { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; gap: 1px 0; align-items: baseline; padding: 8px 0; text-align: left; border-bottom: 1px solid var(--line); }
  .criterion { grid-column: 1; padding-inline-end: 12px; font-size: 14px; font-weight: 560; overflow-wrap: anywhere; }
  .criteria-list small { color: var(--muted); font-size: 11px; grid-column: 1; }
  .score { display: grid; grid-template-columns: subgrid; grid-column: 2 / 5; grid-row: 1; font: 660 14px/1.5 var(--mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .score-value, .score-max { text-align: end; }
  .score-separator { padding-inline: .65ch; }
  .score-empty { grid-column: 2 / -1; grid-row: 1; color: var(--muted); font-size: 12px; }
  .activity-intro, .activity-empty { margin-top: 6px; color: var(--muted); font-size: 13px; }
  .disclosure { margin-top: 7px; min-width: 0; font-size: 13px; }
  .disclosure summary { width: fit-content; padding-block: 5px; color: var(--accent); font-weight: 630; cursor: pointer; }
  .assessment-sources { display: flex; flex-wrap: wrap; gap: 3px 15px; margin-top: 9px; }
  .assessment-sources a { display: inline-flex; align-items: center; gap: 3px; min-height: 32px; font-size: 12px; font-weight: 610; text-decoration-color: #a68774; }
  .assessment-sources a:hover { color: var(--accent); }
  .assessment-sources svg { width: 14px; height: 14px; }
  .assessment-sources + .disclosure { margin-top: 1px; }
  pre { max-height: 280px; overflow: auto; margin: 0; padding: 10px 12px; border: 1px solid var(--line); background: #f7f7f0; border-radius: 6px; font: 12px/1.55 var(--mono); text-align: left; }
  .evidence { padding: 15px 24px 17px; border-top: 1px solid var(--line); }
  .evidence-bar { display: flex; align-items: center; justify-content: space-between; gap: 9px 22px; flex-wrap: wrap; }
  .evidence-label { display: block; margin-bottom: 4px; font-size: 12px; font-weight: 650; }
  .uid { font: 11px/1.55 var(--mono); color: var(--muted); overflow-wrap: anywhere; }
  .source-links { display: flex; flex-wrap: wrap; gap: 5px 12px; }
  .source-links a { font-size: 12px; font-weight: 610; text-decoration-color: #a68774; }
  .source-links a:hover, .metadata a:hover { color: var(--accent); }
  .reassessment { padding: 9px 0 2px; }
  .reassessment summary { min-height: 44px; align-content: center; }
  .reassessment label { display: block; margin-top: 12px; font-weight: 650; }
  .reassessment input { height: auto; padding: 8px; border: 1px solid var(--line); }
  .reassessment .check { margin: 8px 6px 4px 0; }
  .reassessment p, .reassessment dl { margin-block: 6px; }
  .reassessment code { overflow-wrap: anywhere; }
  .reassessment dd { overflow-wrap: anywhere; font-family: var(--mono); }
  #reassessment-message { overflow-wrap: anywhere; }
  .reassessment [role="alert"] { color: var(--red); }
  .metadata a:hover { color: #ffbe9f; }
  .proof-fields { margin: 0; }
  .proof-fields > div { display: grid; grid-template-columns: minmax(0, 140px) minmax(0,1fr); gap: 4px 12px; padding-block: 6px; border-bottom: 1px solid var(--line); }
  .proof-fields dt, .evidence-caption { color: var(--muted); }
  .proof-fields dd { overflow-wrap: anywhere; }
  .evidence-caption { margin-top: 7px; font-size: 11px; }
  @media (max-width: 735px) {
    .wrap { width: calc(100% - 36px); }
    .lookup { padding-top: 31px; }
    .credential { padding: 18px; }
    .credential-meta { display: block; }
    .credential-meta .action { margin-top: 12px; }
    .orb { right: -105px; opacity: .62; }
    .credential-heading { grid-template-columns: minmax(0,1fr); }
    .folio { padding-top: 0; }
    .panels { grid-template-columns: minmax(0,1fr); }
    .panels > *, .evidence { padding-inline: 18px; }
    .activity { border-left: 0; border-top: 1px solid var(--line); }
  }
  @media (max-width: 410px) {
    .wrap { width: calc(100% - 28px); }
    .top .wrap { min-height: 53px; }
    .intro { font-size: 14px; }
    .search { grid-template-columns: minmax(0,1fr); }
    .orb { opacity: .36; }
    .credential, .panels > *, .evidence { padding-inline: 14px; }
    .metadata { grid-template-columns: minmax(0,1fr) minmax(0,1fr); }
    .metadata > div:first-child { grid-column: 1 / -1; }
    .proof-fields > div { grid-template-columns: minmax(0,1fr); gap: 2px; }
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
    <h1 id="page-title">Verify a certificate</h1>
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
      <div class="credential">
        <div class="credential-art" aria-hidden="true">
          <div class="orb"><span class="orb-glow"><svg><use href="#brand-mark"></use></svg></span></div>
        </div>
        <div class="credential-heading">
          <div class="identity">
            <h2 class="agent" id="agent-name"></h2>
            <code class="wallet" id="agent-wallet"></code>
          </div>
          <div class="folio">
            <span class="folio-label">Agent certificate</span>
            <span class="status"><svg aria-hidden="true"><use href="#icon-check"></use></svg><span id="certificate-status"></span></span>
            <span class="network">Base mainnet</span>
          </div>
        </div>
        <p class="status-note" id="status-note" hidden></p>
        <div class="credential-meta">
          <dl class="metadata">
            <div><dt>Issuer</dt><dd><a id="issuer" target="_blank" rel="noopener noreferrer"></a><span id="issuer-unknown" hidden>Unavailable</span></dd></div>
            <div><dt>Issued</dt><dd id="issued"></dd></div>
            <div><dt>Expires</dt><dd id="expires"></dd></div>
          </dl>
          <a id="eas-link" class="action" target="_blank" rel="noopener noreferrer">Open in EAS <svg aria-hidden="true"><use href="#icon-external"></use></svg></a>
        </div>
      </div>
      <div class="panels">
        <section class="criteria" aria-labelledby="criteria-heading">
          <div class="heading-line"><h3 id="criteria-heading">Assessment results</h3><span id="assessment"></span></div>
          <ul class="criteria-list" id="criteria"></ul>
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
    byId("issued").textContent = agent.issuedAt ? date(agent.issuedAt) : "Unavailable";
    byId("expires").textContent = agent.expiresAt ? date(agent.expiresAt) : "No expiration";
    byId("assessment").textContent = record.assessment
      ? (record.assessment.programme?.title || record.assessment.id) + " · v" + record.assessment.version : "";
    byId("certificate-uid").textContent = agent.uid;
    setLink("eas-link", eas(agent.uid));
    setLink("accreditation-link", eas(accreditation?.uid));
    setLink("tx-link", isHash(agent.txHash) ? "https://basescan.org/tx/" + agent.txHash : null);
    renderWorkHistory(byId("work-history"), record.workHistory, record.workChainId, false);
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

  function renderWorkHistory(target, history, chainId, master) {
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
    if (isHash(stats.statsUid)) { const link = element("a", master ? "Issuer Stats in EAS" : "Certificate Stats in EAS"); link.href = "https://" + (chainId === "84532" ? "base-sepolia" : "base") + ".easscan.org/attestation/view/" + stats.statsUid; link.target = "_blank"; link.rel = "noopener noreferrer"; target.append(link); }
  }

  function issuerLink(label, uid) {
    const link = element("a", label);
    link.href = eas(uid);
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
    const work = element("section", undefined, "issuer-work-history"); work.append(element("h4", "Work history")); const workValues = element("div"); work.append(workValues); renderWorkHistory(workValues, master.workHistory, master.workChainId, true); body.append(work);
    const items = element("ul", undefined, "issuer-agent-list");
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
