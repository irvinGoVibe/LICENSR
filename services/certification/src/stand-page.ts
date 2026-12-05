// Demo stand page (see stand.ts). Kept inline so the Vercel function needs no static files.
// Client script avoids template literals on purpose: the page itself is one.
export const STAND_PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Licensr Certification Stand</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  :root {
    --bg: #f8fafc; --surface: #ffffff; --surface-2: #f1f5f9; --text: #0f172a; --muted: #475569; --border: #e2e8f0;
    --primary: #0369a1; --primary-hover: #075985; --on-primary: #ffffff; --primary-weak: #e0f2fe;
    --danger: #b91c1c; --danger-weak: #fee2e2; --ok: #15803d; --ok-weak: #dcfce7; --warn: #a16207; --warn-weak: #fef9c3;
    --shadow: 0 1px 2px rgba(15, 23, 42, 0.06), 0 1px 3px rgba(15, 23, 42, 0.08);
    --radius: 12px; --radius-sm: 8px;
    --font: "Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0b1220; --surface: #111a2b; --surface-2: #17233a; --text: #e2e8f0; --muted: #94a3b8; --border: #24324a;
      --primary: #38bdf8; --primary-hover: #7dd3fc; --on-primary: #04121f; --primary-weak: #0c2a3f;
      --danger: #f87171; --danger-weak: #3a1515; --ok: #4ade80; --ok-weak: #10291a; --warn: #facc15; --warn-weak: #2f2a0e;
      --shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
    }
  }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.55 var(--font); }
  .skip { position: absolute; left: -9999px; top: 8px; background: var(--primary); color: var(--on-primary); padding: 8px 12px; border-radius: var(--radius-sm); z-index: 100; }
  .skip:focus { left: 16px; }
  .wrap { max-width: 1440px; margin: 0 auto; padding: 0 24px; }
  @media (max-width: 640px) { .wrap { padding: 0 16px; } }

  /* Header */
  header.top { background: var(--surface); border-bottom: 1px solid var(--border); }
  .top .wrap { display: flex; flex-wrap: wrap; gap: 16px 24px; align-items: center; justify-content: space-between; padding-top: 16px; padding-bottom: 16px; }
  .brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .logo { width: 36px; height: 36px; border-radius: 10px; background: var(--primary); color: var(--on-primary); display: grid; place-items: center; flex: none; }
  h1 { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -0.01em; }
  .sub { margin: 0; color: var(--muted); font-size: 13px; }
  .pill { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; padding: 3px 10px; border-radius: 999px; background: var(--warn-weak); color: var(--warn); }
  .signin { display: flex; gap: 8px; align-items: flex-end; flex-wrap: wrap; }
  .signin .field { margin: 0; min-width: 240px; }
  .signed { display: flex; gap: 12px; align-items: center; font-size: 14px; color: var(--muted); }

  /* Stepper */
  .steps { list-style: none; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; padding: 0; margin: 20px 0 0; counter-reset: step; }
  .steps li { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); font-size: 13px; font-weight: 500; color: var(--muted); }
  .steps .num { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 700; background: var(--surface-2); color: var(--muted); flex: none; }
  .steps li.done { color: var(--text); }
  .steps li.done .num { background: var(--ok); color: var(--surface); }
  .steps li.current { border-color: var(--primary); color: var(--text); }
  .steps li.current .num { background: var(--primary); color: var(--on-primary); }
  @media (max-width: 760px) { .steps { grid-template-columns: repeat(2, minmax(0, 1fr)); } }

  /* Columns */
  main { margin-top: 4px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; padding-top: 16px; padding-bottom: 16px; }
  @media (max-width: 1100px) { main { grid-template-columns: 1fr; } }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow); min-width: 0; }
  .card-head { display: flex; gap: 12px; align-items: flex-start; padding: 16px 20px; border-bottom: 1px solid var(--border); }
  .role-icon { width: 36px; height: 36px; border-radius: 10px; background: var(--primary-weak); color: var(--primary); display: grid; place-items: center; flex: none; }
  .eyebrow { font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }
  h2 { margin: 0; font-size: 17px; font-weight: 700; }
  .addr-row { display: flex; align-items: center; gap: 6px; margin-top: 4px; min-width: 0; }
  .mono { font-family: var(--mono); font-size: 12px; overflow-wrap: anywhere; }
  .muted { color: var(--muted); }
  .block { padding: 16px 20px; border-bottom: 1px solid var(--border); }
  .block:last-child { border-bottom: 0; }
  h3 { margin: 0 0 4px; font-size: 15px; font-weight: 700; display: flex; align-items: center; gap: 8px; }
  h3 .num { width: 22px; height: 22px; border-radius: 50%; background: var(--surface-2); color: var(--muted); display: grid; place-items: center; font-size: 12px; font-weight: 700; }
  .lead { margin: 0 0 12px; color: var(--muted); font-size: 13px; }

  /* Fields */
  .field { margin: 12px 0 0; }
  label, .label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
  .req { color: var(--danger); margin-left: 2px; }
  .help { font-size: 12px; color: var(--muted); margin-top: 6px; }
  input, select, textarea { width: 100%; min-height: 44px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); font: 16px/1.3 var(--font); transition: border-color 150ms ease, box-shadow 150ms ease; }
  input.mono, textarea.mono { font: 13px/1.3 var(--mono); }
  .manifest-consent { display: flex; align-items: center; gap: 8px; min-height: 44px; }
  .manifest-consent input { width: 16px; height: 16px; min-height: 0; padding: 0; margin: 0; flex: 0 0 auto; accent-color: var(--primary); }
  input:hover, select:hover, textarea:hover { border-color: var(--muted); }
  input:focus-visible, select:focus-visible, textarea:focus-visible, button:focus-visible, a:focus-visible, tr.row:focus-visible, summary:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  select:disabled { background: var(--surface-2); color: var(--muted); cursor: not-allowed; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  @media (max-width: 420px) { .grid2 { grid-template-columns: 1fr; } }

  /* Buttons */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 10px 16px; border-radius: var(--radius-sm); border: 1px solid transparent; font: 600 15px/1 var(--font); cursor: pointer; transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease; touch-action: manipulation; }
  .btn-primary { background: var(--primary); color: var(--on-primary); }
  .btn-primary:hover { background: var(--primary-hover); }
  .btn-secondary { background: var(--surface); color: var(--text); border-color: var(--border); }
  .btn-secondary:hover { border-color: var(--muted); }
  .btn-danger { background: transparent; color: var(--danger); border-color: var(--danger); }
  .btn-danger:hover, .btn-danger.armed { background: var(--danger); color: var(--surface); }
  .btn-sm { min-height: 36px; padding: 6px 12px; font-size: 13px; }
  .btn-icon { min-height: 44px; min-width: 44px; padding: 0; background: transparent; color: var(--muted); border-color: var(--border); }
  .btn-icon:hover { color: var(--danger); border-color: var(--danger); }
  .copy { min-height: 28px; min-width: 28px; padding: 4px; border: 0; background: transparent; color: var(--muted); border-radius: 6px; cursor: pointer; display: inline-grid; place-items: center; flex: none; }
  .copy:hover { color: var(--primary); background: var(--surface-2); }
  .btn[disabled], .btn[aria-busy="true"] { opacity: 0.6; cursor: not-allowed; }
  .btn[aria-busy="true"]::before { content: ""; width: 14px; height: 14px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin 700ms linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 16px; }
  .link { color: var(--primary); font-weight: 600; font-size: 13px; text-decoration: none; display: inline-flex; align-items: center; gap: 4px; min-height: 36px; }
  .link:hover { text-decoration: underline; }
  .add { margin-top: 8px; }

  /* Criteria editor */
  .crit-head, .crit { display: grid; grid-template-columns: 1fr 1.3fr 0.7fr 0.7fr 44px; gap: 6px; align-items: center; }
  .crit-head { font-size: 12px; font-weight: 600; color: var(--muted); margin: 8px 0 4px; }
  .crit { margin-bottom: 6px; }
  .crit input { padding: 8px 9px; font-size: 14px; }
  @media (max-width: 480px) {
    .crit-head { display: none; }
    .crit { grid-template-columns: 1fr 1fr 44px; }
    .crit input[data-f="title"] { grid-column: span 2; }
  }

  /* Results */
  .result { margin-top: 12px; padding: 12px; border-radius: var(--radius-sm); font-size: 13px; display: grid; gap: 4px; }
  .result.ok { background: var(--ok-weak); }
  .result.err { background: var(--danger-weak); color: var(--danger); }
  .result .title { font-weight: 700; display: flex; align-items: center; gap: 6px; }
  .result.ok .title { color: var(--ok); }
  .empty { padding: 14px; border: 1px dashed var(--border); border-radius: var(--radius-sm); color: var(--muted); font-size: 13px; text-align: center; }

  /* Lists */
  .list { list-style: none; padding: 0; margin: 8px 0 0; display: grid; gap: 8px; }
  .item { border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 12px; background: var(--surface); transition: border-color 150ms ease; }
  .item.sel { border-color: var(--primary); box-shadow: inset 3px 0 0 var(--primary); }
  .item .t { font-weight: 700; font-size: 14px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .item .m { font-size: 12px; color: var(--muted); }
  .item .acts { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 8px; }

  /* Badges */
  .badge { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 700; white-space: nowrap; }
  .b-ok { background: var(--ok-weak); color: var(--ok); }
  .b-bad { background: var(--danger-weak); color: var(--danger); }
  .b-warn { background: var(--warn-weak); color: var(--warn); }
  .b-info { background: var(--primary-weak); color: var(--primary); }
  .verdict { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
  .verdict .badge { font-size: 14px; padding: 6px 12px; }

  /* Tables */
  .tbl-wrap { overflow-x: auto; margin-top: 10px; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); vertical-align: top; }
  tr:last-child td { border-bottom: 0; }
  th { font-weight: 600; color: var(--muted); font-size: 12px; background: var(--surface-2); }
  td.num { font-variant-numeric: tabular-nums; }
  tr.row { cursor: pointer; }
  tr.row:hover td { background: var(--surface-2); }

  /* Chain */
  .chain { list-style: none; padding: 0; margin: 12px 0 0; display: grid; gap: 6px; }
  .chain li { display: flex; gap: 10px; align-items: flex-start; padding: 10px; border-radius: var(--radius-sm); background: var(--surface-2); font-size: 13px; }
  .chain li .ic { color: var(--ok); flex: none; margin-top: 1px; }
  .chain li.fail .ic { color: var(--danger); }

  /* Activity */
  .activity { margin-bottom: 32px; }
  .activity summary { cursor: pointer; font-weight: 700; padding: 14px 20px; list-style: none; display: flex; justify-content: space-between; align-items: center; }
  .activity summary::-webkit-details-marker { display: none; }
  .activity pre { margin: 0; padding: 0 20px 16px; max-height: 320px; overflow: auto; font: 12px/1.5 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; color: var(--muted); }

  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  [hidden] { display: none !important; }
  @media (prefers-reduced-motion: reduce) { *, *::before { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }
</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>

<header class="top">
  <div class="wrap">
    <div class="brand">
      <div class="logo" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg></div>
      <div>
        <h1>Licensr Certification Stand</h1>
        <p class="sub">Accreditation → master certificate → agent card and certificate → verification <span class="pill" title="Issuance writes permanent records to Base mainnet">Base mainnet · live records</span></p>
      </div>
    </div>
    <form class="signin" id="signin-form">
      <div class="field">
        <label for="token">Admin token</label>
        <input id="token" type="password" autocomplete="current-password" required>
      </div>
      <button class="btn btn-primary" type="submit" id="connect">Sign in</button>
    </form>
    <div class="signed" id="signed" hidden>
      <span class="badge b-ok"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>Signed in</span>
      <button class="btn btn-secondary btn-sm" type="button" data-act="signout">Sign out</button>
    </div>
  </div>
</header>

<div class="wrap">
  <ol class="steps" aria-label="Progress">
    <li id="st-1"><span class="num">1</span>Accredit issuer</li>
    <li id="st-2"><span class="num">2</span>Issue master certificate</li>
    <li id="st-3"><span class="num">3</span>Issue agent certificate</li>
    <li id="st-4"><span class="num">4</span>Verify</li>
  </ol>
</div>

<main id="main" class="wrap" tabindex="-1">
  <!-- Licensr -->
  <section class="card" aria-labelledby="h-licensr">
    <div class="card-head">
      <div class="role-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.5 13.5 17 22l-5-3-5 3 1.5-8.5"/></svg></div>
      <div style="min-width:0">
        <div class="eyebrow">Accreditor</div>
        <h2 id="h-licensr">Licensr</h2>
        <div class="addr-row"><span class="mono muted" id="addr-licensr">Sign in to load addresses</span></div>
      </div>
    </div>

    <form class="block" id="acc-form" novalidate>
      <h3><span class="num">1</span>Accredit an issuer</h3>
      <p class="lead">Grant an issuer the right to issue certificates under a methodology in one scope.</p>
      <div class="field">
        <label for="acc-issuer">Issuer wallet address<span class="req" aria-hidden="true">*</span></label>
        <input id="acc-issuer" class="mono" placeholder="0x…" autocomplete="off" spellcheck="false" aria-describedby="acc-issuer-help" required>
        <div class="help" id="acc-issuer-help">The issuer creates the wallet and sends you its address. Defaults to the stand's demo issuer.</div>
      </div>
      <div class="field">
        <label for="methodologyId">Methodology<span class="req" aria-hidden="true">*</span></label>
        <input id="methodologyId" value="demo-methodology" required>
      </div>
      <div class="grid2">
        <div class="field">
          <label for="acc-scope">Scope</label>
          <select id="acc-scope" class="scope-select"></select>
        </div>
        <div class="field">
          <label for="acc-exp">Valid for</label>
          <select id="acc-exp" class="exp-select"></select>
        </div>
      </div>
      <div class="actions"><button class="btn btn-primary" type="submit" data-act="accredit">Accredit issuer</button></div>
      <div id="out-acc" aria-live="polite"></div>
    </form>

    <div class="block">
      <h3>Issued accreditations</h3>
      <div id="acc-list"></div>
    </div>
  </section>

  <!-- Issuer -->
  <section class="card" aria-labelledby="h-issuer">
    <div class="card-head">
      <div class="role-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V8l7-5 7 5v13"/><path d="M9 21v-6h6v6"/></svg></div>
      <div style="min-width:0; flex:1">
        <div class="eyebrow">Issuer</div>
        <h2 id="h-issuer">Certification body</h2>
        <div class="addr-row"><span class="mono muted" id="addr-issuer">—</span></div>
        <div class="actions" style="margin-top:10px">
          <button class="btn btn-secondary btn-sm" type="button" id="wallet-btn" data-act="wallet">Connect wallet</button>
          <span class="badge b-info" id="wallet-mode">Signing with demo key</span>
        </div>
      </div>
    </div>

    <form class="block" id="master-form" novalidate>
      <h3><span class="num">2</span>Issue a master certificate</h3>
      <p class="lead">Define an assessment and the fields every agent certificate under it will be scored on.</p>
      <div class="field">
        <label for="master-acc">Accreditation<span class="req" aria-hidden="true">*</span></label>
        <select id="master-acc" aria-describedby="master-acc-help"></select>
        <div class="help" id="master-acc-help">Only active accreditations of the current issuer are listed.</div>
      </div>
      <div class="grid2">
        <div class="field">
          <label for="assessmentId">Assessment<span class="req" aria-hidden="true">*</span></label>
          <input id="assessmentId" value="demo-assessment" required>
        </div>
        <div class="field">
          <label for="assessmentVersion">Version<span class="req" aria-hidden="true">*</span></label>
          <input id="assessmentVersion" value="1.0" required>
        </div>
      </div>
      <div class="grid2">
        <div class="field">
          <label for="master-scope">Scope</label>
          <select id="master-scope" class="scope-select" disabled aria-describedby="master-scope-help"></select>
          <div class="help" id="master-scope-help">Taken from the accreditation.</div>
        </div>
        <div class="field">
          <label for="master-exp">Valid for</label>
          <select id="master-exp" class="exp-select"></select>
        </div>
      </div>
      <div class="field">
        <label for="assessmentHash">Assessment description hash (bytes32)</label>
        <input id="assessmentHash" class="mono" spellcheck="false">
      </div>
      <fieldset class="field" style="border:0;padding:0;margin-top:16px">
        <legend class="label">Certificate fields</legend>
        <div class="crit-head" aria-hidden="true"><span>Key</span><span>Title</span><span>Min</span><span>Max</span><span></span></div>
        <div id="crit-list"></div>
        <button class="btn btn-secondary btn-sm add" type="button" data-act="add-crit">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add field
        </button>
        <div class="help">Min and max are optional. Each agent certificate must score every field within its range.</div>
      </fieldset>
      <div class="actions"><button class="btn btn-primary" type="submit" data-act="master">Issue master certificate</button></div>
      <div id="out-master" aria-live="polite"></div>
    </form>

    <div class="block">
      <h3>Master certificates</h3>
      <p class="lead">Pick one to issue agent certificates under it.</p>
      <div id="master-list"></div>
    </div>

    <form class="block" id="agent-form" novalidate hidden>
      <h3><span class="num">3</span>Issue an agent certificate</h3>
      <div class="result" id="picked-master" style="background:var(--surface-2)"></div>
      <div class="field">
        <label for="agentId">ERC-8004 agent ID<span class="req" aria-hidden="true">*</span></label>
        <input id="agentId" class="mono" placeholder="eip155:8453:0x…:…" spellcheck="false" aria-describedby="agent-id-help" required>
        <div class="help" id="agent-id-help">Use an existing Base registration owned by the presentation key, or <a class="link" href="#agent-card-form">issue an agent card</a> below.</div>
      </div>
      <div class="field">
        <label for="presentationKey">Certificant wallet (presentation key)<span class="req" aria-hidden="true">*</span></label>
        <input id="presentationKey" class="mono" placeholder="0x…" spellcheck="false" required>
      </div>
      <div class="field">
        <label for="manifest">Agent manifest (JSON)<span class="req" aria-hidden="true">*</span></label>
        <textarea id="manifest" class="mono" rows="8" spellcheck="false" aria-describedby="manifest-help" required></textarea>
        <div class="help" id="manifest-help">This JSON becomes public after the certificate is confirmed. Include only data safe to publish. A change to the code or settings described here requires a new assessment for the changed version.</div>
        <div class="help mono" id="manifest-digest" aria-live="polite"></div>
        <label class="manifest-consent"><input type="checkbox" id="manifest-publication-consent" required> I agree to publish this manifest after issuance.</label>
      </div>
      <fieldset class="field" style="border:0;padding:0;margin-top:16px">
        <legend class="label">Scores</legend>
        <div id="results-list"></div>
      </fieldset>
      <div class="grid2">
        <div class="field">
          <label for="outcome">Report outcome</label>
          <select id="outcome"><option value="passed">Passed</option><option value="failed">Failed</option></select>
        </div>
        <div class="field">
          <label for="agent-exp">Valid for</label>
          <select id="agent-exp" class="exp-select"></select>
        </div>
      </div>
      <div class="actions">
        <button class="btn btn-primary" type="submit" data-act="agent">Issue agent certificate</button>
      </div>
      <div id="out-agent" aria-live="polite"></div>
    </form>
  </section>

  <!-- Certificant -->
  <section class="card" aria-labelledby="h-holder">
    <div class="card-head">
      <div class="role-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4M8 16h.01M16 16h.01"/></svg></div>
      <div style="min-width:0">
        <div class="eyebrow">Certificant</div>
        <h2 id="h-holder">Agent owner</h2>
        <div class="addr-row"><span class="mono muted" id="addr-holder">—</span></div>
      </div>
    </div>

    <form class="block" id="agent-card-form" novalidate>
      <h3>Issue an ERC-8004 agent card</h3>
      <p class="lead">Licensr pays for registration on Base and transfers the card to the demo holder wallet.</p>
      <div class="field">
        <label for="agent-card-name">Agent name</label>
        <input id="agent-card-name" required>
      </div>
      <div class="field">
        <label for="agent-card-description">Description</label>
        <textarea id="agent-card-description" rows="2" required></textarea>
      </div>
      <div class="field">
        <label for="agent-card-service">Service</label>
        <select id="agent-card-service"><option value="web">Web</option><option>MCP</option><option>A2A</option></select>
      </div>
      <div class="field">
        <label for="agent-card-endpoint">Service endpoint</label>
        <input id="agent-card-endpoint" type="url" inputmode="url" spellcheck="false" placeholder="https://…" required>
      </div>
      <div class="actions"><button class="btn btn-primary" type="submit" data-act="agent-card">Issue agent card</button></div>
      <div id="out-agent-card" aria-live="polite"></div>
    </form>

    <form class="block" id="holder-form" novalidate>
      <h3>My certificates</h3>
      <p class="lead">All agent certificates issued to a wallet, read from the EAS indexer.</p>
      <div class="field">
        <label for="holder-addr">Owner wallet address</label>
        <input id="holder-addr" class="mono" placeholder="0x…" spellcheck="false">
      </div>
      <div class="actions"><button class="btn btn-primary" type="submit" data-act="holder-certs">Show all certificates</button></div>
      <div id="out-holder" aria-live="polite"></div>
    </form>

    <form class="block" id="verify-form" novalidate>
      <h3><span class="num">4</span>Verify a certificate</h3>
      <p class="lead">Anyone can check the full chain by the agent certificate UID.</p>
      <div class="field">
        <label for="verify-uid">Agent certificate UID<span class="req" aria-hidden="true">*</span></label>
        <input id="verify-uid" class="mono" placeholder="0x…" spellcheck="false" required>
      </div>
      <div class="field">
        <label for="verify-scope">Required scope</label>
        <select id="verify-scope" class="scope-select" data-empty="Any scope"></select>
      </div>
      <div class="actions"><button class="btn btn-primary" type="submit" data-act="verify">Verify</button></div>
      <div id="out-verify" aria-live="polite"></div>
    </form>
  </section>
</main>

<div class="wrap">
  <details class="card activity" open>
    <summary>Activity log <span class="muted" style="font-weight:500;font-size:13px">API calls and responses</span></summary>
    <pre id="log-pre" aria-live="polite">Enter the admin token and sign in.</pre>
  </details>
</div>

<script>
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var store = {
    get: function (k) { try { return localStorage.getItem('stand.' + k) || ''; } catch (e) { return ''; } },
    set: function (k, v) { try { localStorage.setItem('stand.' + k, v); } catch (e) {} }
  };
  function parseStored(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  var state = {
    token: store.get('token'), holder: '', demoIssuer: '', wallet: '', signedIn: false, verified: false,
    agent: store.get('agent'), picked: store.get('picked'),
    masters: parseStored(store.get('masters')) || [], accs: parseStored(store.get('accs')) || []
  };
  var SCOPES = [
    ['finance-payments', 'Finance & payments'], ['healthcare', 'Healthcare'], ['legal', 'Legal advice'],
    ['customer-support', 'Customer support'], ['hr-recruiting', 'HR & recruiting'], ['education', 'Education'],
    ['e-commerce', 'E-commerce'], ['cybersecurity', 'Cybersecurity'], ['software-dev', 'Software development'],
    ['data-analytics', 'Data analytics']
  ];
  var EXPIRY = [['0', 'No expiry'], ['3600', '1 hour'], ['86400', '1 day'], ['2592000', '30 days'], ['31536000', '1 year']];
  var EAS_SCAN = 'https://base.easscan.org/attestation/view/';
  var TX_SCAN = 'https://basescan.org/tx/';
  var STATUS = {
    valid: ['Valid', 'b-ok'], revoked: ['Revoked', 'b-bad'], expired: ['Expired', 'b-bad'],
    out_of_scope: ['Out of scope', 'b-warn'], invalid_chain: ['Invalid chain', 'b-bad']
  };
  var LINK = { accreditation: 'Accreditation', master: 'Master certificate', agent: 'Agent certificate' };
  var ICON = {
    check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    x: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    warn: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    ext: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>',
    trash: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>'
  };

  /* ---------- helpers ---------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function svg(name) { var s = el('span'); s.innerHTML = ICON[name]; s.style.display = 'inline-flex'; return s; }
  function same(a, b) { return (a || '').toLowerCase() === (b || '').toLowerCase(); }
  function short(h) { return h ? h.slice(0, 10) + '…' + h.slice(-6) : '—'; }
  function hex(ch) { return '0x' + new Array(65).join(ch); }
  function scopeName(v) { for (var i = 0; i < SCOPES.length; i++) if (SCOPES[i][0] === v) return SCOPES[i][1]; return v || '—'; }
  function expiresAt(selId) { var s = Number($(selId).value) || 0; return s ? Math.floor(Date.now() / 1000) + s : 0; }
  function when(ms) { return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); }
  function badge(text, cls, icon) { var b = el('span', 'badge ' + cls); if (icon) b.appendChild(svg(icon)); b.appendChild(document.createTextNode(text)); return b; }
  function statusBadge(status) {
    var s = STATUS[status] || [status, 'b-warn'];
    return badge(s[0], s[1], status === 'valid' ? 'check' : status === 'out_of_scope' ? 'warn' : 'x');
  }
  function link(href, text) {
    var a = el('a', 'link', text); a.href = href; a.target = '_blank'; a.rel = 'noopener';
    a.appendChild(svg('ext'));
    var sr = el('span', 'sr', ' (opens in a new tab)'); a.appendChild(sr);
    return a;
  }
  function copyBtn(value, what) {
    var b = el('button', 'copy'); b.type = 'button'; b.innerHTML = ICON.copy;
    b.setAttribute('aria-label', 'Copy ' + what); b.title = 'Copy ' + what;
    b.addEventListener('click', function (ev) {
      ev.stopPropagation();
      try { navigator.clipboard.writeText(value); log('Copied ' + what + '.'); } catch (e) {}
    });
    return b;
  }
  function addrLine(value, what) {
    var row = el('div', 'addr-row');
    row.appendChild(el('span', 'mono muted', value));
    row.appendChild(copyBtn(value, what));
    return row;
  }
  function log(line) { var pre = $('log-pre'); pre.textContent = new Date().toLocaleTimeString() + '  ' + line + '\n' + pre.textContent; }

  async function call(method, path, body, admin) {
    var headers = { 'content-type': 'application/json' };
    if (admin) headers.authorization = 'Bearer ' + state.token;
    var res = await fetch(path, { method: method, headers: headers, body: body === undefined ? undefined : JSON.stringify(body) });
    var json = await res.json().catch(function () { return {}; });
    log(method + ' ' + path + ' → ' + res.status + '\n' + JSON.stringify(json, null, 1) + '\n');
    return { ok: res.ok, status: res.status, json: json };
  }

  function showError(outId, message) {
    var out = $(outId); out.textContent = '';
    var box = el('div', 'result err'); box.setAttribute('role', 'alert');
    var t = el('div', 'title'); t.appendChild(svg('x')); t.appendChild(document.createTextNode(message));
    box.appendChild(t); out.appendChild(box);
  }
  function showWrite(outId, title, r) {
    var out = $(outId); out.textContent = '';
    if (!r.ok) {
      var e = r.json.error || {};
      showError(outId, (e.message || 'No response from the service') + (e.code ? ' (' + e.code + ')' : ''));
      return;
    }
    var box = el('div', 'result ok');
    var t = el('div', 'title'); t.appendChild(svg('check')); t.appendChild(document.createTextNode(title));
    box.appendChild(t);
    box.appendChild(addrLine(r.json.uid, 'UID'));
    var links = el('div', 'actions'); links.style.marginTop = '0';
    links.appendChild(link(EAS_SCAN + r.json.uid, 'View on EAS'));
    if (r.json.txHash) links.appendChild(link(TX_SCAN + r.json.txHash, 'Transaction'));
    box.appendChild(links);
    out.appendChild(box);
  }
  function need(cond, outId, message) { if (!cond) showError(outId, message); return cond; }
  function isAddr(v) { return /^0x[0-9a-fA-F]{40}$/.test(v); }
  function isB32(v) { return /^0x[0-9a-fA-F]{64}$/.test(v); }

  /* ---------- criteria editor ---------- */
  var critSeq = 0;
  function critRow(c) {
    var row = el('div', 'crit'), n = ++critSeq;
    [['key', 'Key', c.key || ''], ['title', 'Title', c.title || ''], ['min', 'Min', c.min === undefined ? '' : c.min], ['max', 'Max', c.max === undefined ? '' : c.max]].forEach(function (f) {
      var i = el('input');
      i.dataset.f = f[0]; i.value = f[2]; i.placeholder = f[1];
      i.setAttribute('aria-label', 'Field ' + n + ' ' + f[1].toLowerCase());
      if (f[0] === 'min' || f[0] === 'max') i.inputMode = 'decimal';
      row.appendChild(i);
    });
    var x = el('button', 'btn btn-icon'); x.type = 'button'; x.dataset.act = 'del-crit';
    x.innerHTML = ICON.trash; x.setAttribute('aria-label', 'Remove field ' + n);
    row.appendChild(x);
    $('crit-list').appendChild(row);
    return row;
  }
  function readCriteria() {
    var out = [];
    Array.prototype.forEach.call($('crit-list').children, function (row) {
      var c = {};
      row.querySelectorAll('input').forEach(function (i) {
        var v = i.value.trim();
        if (!v) return;
        c[i.dataset.f] = i.dataset.f === 'min' || i.dataset.f === 'max' ? Number(v) : v;
      });
      if (c.key) out.push(c);
    });
    return out;
  }

  /* ---------- issuer context ---------- */
  function currentIssuer() { return state.wallet || state.demoIssuer; }
  function saveAccs() { store.set('accs', JSON.stringify(state.accs)); }
  function saveMasters() { store.set('masters', JSON.stringify(state.masters)); }
  function whoIs(addr) {
    if (same(addr, state.wallet)) return 'connected wallet';
    if (same(addr, state.demoIssuer)) return 'demo issuer';
    return 'external wallet';
  }
  function emptyBox(text) { return el('div', 'empty', text); }

  function renderAccs() {
    var box = $('acc-list'); box.textContent = '';
    if (!state.accs.length) box.appendChild(emptyBox('No accreditations yet. Accredit an issuer above.'));
    else {
      var ul = el('ul', 'list');
      state.accs.forEach(function (a) {
        var li = el('li', 'item'); li.dataset.uid = a.uid;
        var t = el('div', 't', a.methodologyId);
        t.appendChild(badge(scopeName(a.scope), 'b-info'));
        t.appendChild(a.revoked ? badge('Revoked', 'b-bad', 'x') : badge('Active', 'b-ok', 'check'));
        li.appendChild(t);
        li.appendChild(el('div', 'm', 'Issuer · ' + whoIs(a.issuer)));
        li.appendChild(addrLine(a.issuer, 'issuer address'));
        li.appendChild(el('div', 'm', 'Issued ' + when(a.issuedAt)));
        var acts = el('div', 'acts');
        acts.appendChild(link(EAS_SCAN + a.uid, 'View on EAS'));
        if (!a.revoked) { var rv = el('button', 'btn btn-danger btn-sm', 'Revoke'); rv.type = 'button'; rv.dataset.act = 'revoke-acc'; rv.dataset.danger = '1'; acts.appendChild(rv); }
        li.appendChild(acts);
        ul.appendChild(li);
      });
      box.appendChild(ul);
    }
    renderAccSelect();
  }
  function renderAccSelect() {
    var sel = $('master-acc'), keep = sel.value;
    sel.textContent = '';
    var mine = state.accs.filter(function (a) { return !a.revoked && same(a.issuer, currentIssuer()); });
    if (!mine.length) sel.appendChild(new Option('No active accreditation for this issuer', ''));
    mine.forEach(function (a) { sel.appendChild(new Option(a.methodologyId + ' · ' + scopeName(a.scope), a.uid)); });
    if (keep && mine.some(function (a) { return a.uid === keep; })) sel.value = keep;
    syncMasterScope();
  }
  function selectedAcc() {
    var uid = $('master-acc').value;
    for (var i = 0; i < state.accs.length; i++) if (state.accs[i].uid === uid) return state.accs[i];
    return null;
  }
  function syncMasterScope() { var a = selectedAcc(); $('master-scope').value = a ? a.scope : ''; }

  function issuerMasters() {
    if (!currentIssuer()) return [];
    return state.masters.filter(function (m) { return same(m.issuer || state.demoIssuer, currentIssuer()); });
  }
  function pickedMaster() {
    var list = issuerMasters();
    for (var i = 0; i < list.length; i++) if (list[i].uid === state.picked && !list[i].revoked) return list[i];
    return null;
  }
  function renderMasters() {
    var box = $('master-list'); box.textContent = '';
    var list = issuerMasters();
    if (!list.length) { box.appendChild(emptyBox('This issuer has no master certificates yet.')); return; }
    var ul = el('ul', 'list');
    list.forEach(function (m) {
      var li = el('li', 'item' + (m.uid === state.picked && !m.revoked ? ' sel' : '')); li.dataset.uid = m.uid;
      var t = el('div', 't', m.assessmentId + ' v' + m.assessmentVersion);
      t.appendChild(badge(scopeName(m.scope), 'b-info'));
      if (m.revoked) t.appendChild(badge('Revoked', 'b-bad', 'x'));
      li.appendChild(t);
      li.appendChild(el('div', 'm', m.criteria.length + (m.criteria.length === 1 ? ' field' : ' fields') + ' · issued ' + when(m.issuedAt)));
      li.appendChild(addrLine(m.uid, 'master certificate UID'));
      var acts = el('div', 'acts');
      if (!m.revoked) {
        var sel = m.uid === state.picked;
        var pick = el('button', 'btn btn-sm ' + (sel ? 'btn-secondary' : 'btn-primary'), sel ? 'Selected' : 'Issue under this');
        pick.type = 'button'; pick.dataset.act = 'pick-master'; pick.setAttribute('aria-pressed', sel ? 'true' : 'false');
        acts.appendChild(pick);
      }
      acts.appendChild(link(EAS_SCAN + m.uid, 'View on EAS'));
      if (!m.revoked) { var rv = el('button', 'btn btn-danger btn-sm', 'Revoke'); rv.type = 'button'; rv.dataset.act = 'revoke-master'; rv.dataset.danger = '1'; acts.appendChild(rv); }
      li.appendChild(acts);
      ul.appendChild(li);
    });
    box.appendChild(ul);
  }
  function renderAgentForm() {
    var m = pickedMaster();
    $('agent-form').hidden = !m;
    if (!m) return;
    var p = $('picked-master'); p.textContent = '';
    p.appendChild(el('div', 'title', 'Under ' + m.assessmentId + ' v' + m.assessmentVersion + ' · ' + scopeName(m.scope)));
    p.appendChild(addrLine(m.uid, 'master certificate UID'));
    p.appendChild(link('/master-certificates/' + m.uid + '/manifest-profile', 'Manifest format and generator'));
    $('manifest-digest').textContent = '';
    $('manifest-publication-consent').checked = false;
    var box = $('results-list'); box.textContent = '';
    if (!m.criteria.length) box.appendChild(emptyBox('This master certificate has no fields.'));
    m.criteria.forEach(function (c) {
      var range = (c.min !== undefined ? c.min : '…') + ' – ' + (c.max !== undefined ? c.max : '…');
      var f = el('div', 'field');
      var lab = el('label', '', (c.title || c.key));
      var i = el('input'); i.dataset.key = c.key; i.inputMode = 'decimal'; i.required = true;
      i.value = c.max !== undefined ? c.max : c.min !== undefined ? c.min : 1;
      lab.htmlFor = i.id = 'res-' + c.key;
      var h = el('div', 'help', 'Allowed range: ' + range); h.id = 'res-help-' + c.key;
      i.setAttribute('aria-describedby', h.id);
      f.appendChild(lab); f.appendChild(i); f.appendChild(h);
      box.appendChild(f);
    });
  }
  function readResults() {
    var r = {};
    $('results-list').querySelectorAll('input').forEach(function (i) { r[i.dataset.key] = Number(i.value); });
    return r;
  }
  function renderIssuer() {
    $('addr-issuer').textContent = currentIssuer() || '—';
    $('wallet-btn').textContent = state.wallet ? 'Disconnect wallet' : 'Connect wallet';
    $('wallet-mode').textContent = state.wallet ? 'Signing with your wallet' : 'Signing with demo key';
    renderAccs();
    renderMasters();
    renderAgentForm();
    renderProgress();
  }
  function renderProgress() {
    var done = [
      !!currentIssuer() && state.accs.some(function (a) { return !a.revoked && same(a.issuer, currentIssuer()); }),
      issuerMasters().some(function (m) { return !m.revoked; }),
      !!state.agent,
      state.verified
    ];
    var current = done.indexOf(false);
    for (var i = 0; i < 4; i++) {
      var li = $('st-' + (i + 1));
      li.className = done[i] ? 'done' : i === current ? 'current' : '';
      if (i === current) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    }
  }

  /* ---------- wallet ---------- */
  async function ensureBase() {
    try {
      await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x2105' }] });
    } catch (e) {
      if (e && e.code === 4902) {
        await window.ethereum.request({ method: 'wallet_addEthereumChain', params: [{
          chainId: '0x2105', chainName: 'Base', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
          rpcUrls: ['https://mainnet.base.org'], blockExplorerUrls: ['https://basescan.org']
        }] });
      } else throw e;
    }
  }
  async function signed(kind, fields) {
    if (!state.wallet) {
      var s = await call('POST', '/stand/sign', { kind: kind, fields: fields }, true);
      return s.ok ? s.json : null;
    }
    var td = await call('POST', '/stand/typed-data', { kind: kind, fields: fields, signer: state.wallet }, true);
    if (!td.ok) return null;
    await ensureBase();
    log('Waiting for the wallet signature…');
    var sig = await window.ethereum.request({ method: 'eth_signTypedData_v4', params: [state.wallet, JSON.stringify(td.json.typedData)] });
    var v = parseInt(sig.slice(130, 132), 16);
    if (v < 27) v += 27;
    td.json.body.signature = { v: v, r: '0x' + sig.slice(2, 66), s: '0x' + sig.slice(66, 130) };
    return td.json.body;
  }

  /* ---------- actions ---------- */
  var actions = {
    accredit: async function () {
      var issuer = $('acc-issuer').value.trim() || state.demoIssuer;
      if (!need(isAddr(issuer), 'out-acc', 'Enter a valid wallet address (0x followed by 40 hex characters).')) { $('acc-issuer').focus(); return; }
      if (!need($('methodologyId').value.trim(), 'out-acc', 'Enter a methodology.')) { $('methodologyId').focus(); return; }
      var body = { issuer: issuer, methodologyId: $('methodologyId').value.trim(), scope: $('acc-scope').value, expiresAt: expiresAt('acc-exp') };
      var r = await call('POST', '/accreditations', body, true);
      showWrite('out-acc', 'Issuer accredited', r);
      if (!r.ok) return;
      state.accs.unshift({ uid: r.json.uid, issuer: issuer, methodologyId: body.methodologyId, scope: body.scope, issuedAt: Date.now(), revoked: false });
      saveAccs();
      renderIssuer();
    },
    'revoke-acc': async function (b) {
      var uid = b.closest('li').dataset.uid;
      var r = await call('POST', '/accreditations/' + uid + '/revoke', {}, true);
      showWrite('out-acc', 'Accreditation revoked', r);
      if (r.ok) { state.accs.forEach(function (a) { if (a.uid === uid) a.revoked = true; }); saveAccs(); renderIssuer(); }
    },
    wallet: async function () {
      if (state.wallet) { state.wallet = ''; log('Wallet disconnected. Signing with the demo key.'); renderIssuer(); return; }
      if (!window.ethereum) { log('No browser wallet found. Install MetaMask or another EIP-1193 wallet.'); showError('out-master', 'No browser wallet found. Install MetaMask or another browser wallet.'); return; }
      var list = await window.ethereum.request({ method: 'eth_requestAccounts' });
      await ensureBase();
      state.wallet = list[0];
      log('Connected wallet ' + state.wallet + '. Accredit this address in the Licensr column.');
      if (!$('acc-issuer').value || same($('acc-issuer').value, state.demoIssuer)) $('acc-issuer').value = state.wallet;
      renderIssuer();
    },
    master: async function () {
      var acc = selectedAcc();
      if (!need(acc, 'out-master', 'Select an accreditation of this issuer first.')) { $('master-acc').focus(); return; }
      var criteria = readCriteria();
      if (!need(criteria.length, 'out-master', 'Add at least one certificate field with a key.')) return;
      var hash = $('assessmentHash').value.trim();
      if (!need(isB32(hash), 'out-master', 'Assessment hash must be 0x followed by 64 hex characters.')) { $('assessmentHash').focus(); return; }
      var body = await signed('master', {
        accreditationUid: acc.uid, assessmentId: $('assessmentId').value.trim(), assessmentVersion: $('assessmentVersion').value.trim(),
        assessmentHash: hash, scope: acc.scope, criteria: criteria, expiresAt: expiresAt('master-exp')
      });
      if (!body) { showError('out-master', 'Signing failed. See the activity log.'); return; }
      var r = await call('POST', '/master-certificates', body);
      showWrite('out-master', 'Master certificate issued', r);
      if (!r.ok) return;
      state.masters.unshift({ uid: r.json.uid, assessmentId: body.assessmentId, assessmentVersion: body.assessmentVersion,
        scope: body.scope, criteria: body.criteria, issuer: body.issuer, issuedAt: Date.now(), revoked: false });
      saveMasters();
      state.picked = r.json.uid; store.set('picked', r.json.uid);
      renderIssuer();
    },
    'pick-master': async function (b) {
      state.picked = b.closest('li').dataset.uid; store.set('picked', state.picked);
      renderIssuer();
      $('agent-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
      $('agentId').focus({ preventScroll: true });
    },
    'revoke-master': async function (b) {
      var uid = b.closest('li').dataset.uid;
      var body = await signed('revoke-master', { uid: uid });
      if (!body) { showError('out-master', 'Signing failed. See the activity log.'); return; }
      var r = await call('POST', '/revocations', body);
      showWrite('out-master', 'Master certificate revoked', r);
      if (r.ok) { state.masters.forEach(function (m) { if (m.uid === uid) m.revoked = true; }); saveMasters(); renderIssuer(); }
    },
    'agent-card': async function () {
      var name = $('agent-card-name'), description = $('agent-card-description'), endpoint = $('agent-card-endpoint');
      if (!need(name.value.trim(), 'out-agent-card', 'Enter an agent name.')) { name.focus(); return; }
      if (!need(description.value.trim(), 'out-agent-card', 'Enter a description.')) { description.focus(); return; }
      if (!need(endpoint.value && endpoint.validity.valid, 'out-agent-card', 'Enter a valid service endpoint URL.')) { endpoint.focus(); return; }
      var card = { name: name.value.trim(), description: description.value.trim(), services: [
        { name: $('agent-card-service').value, endpoint: endpoint.value.trim() }
      ] };
      var out = $('out-agent-card');
      out.textContent = 'Registering the card and waiting for Base confirmations…';
      try {
        var signedCard = await call('POST', '/stand/sign', { kind: 'agent-card', fields: card }, true);
        if (!signedCard.ok) { showError('out-agent-card', signedCard.json.error?.message || 'Card signing failed.'); return; }
        var r = await call('POST', '/agent-cards', signedCard.json);
        if (!r.ok) { showError('out-agent-card', r.json.error?.message || 'Card registration failed.'); return; }
        $('agentId').value = r.json.agentId;
        $('presentationKey').value = state.holder;
        store.set('agent-card-' + state.holder, r.json.agentId);
        var box = el('div', 'result ok');
        box.appendChild(el('div', 'title', 'Agent card issued'));
        box.appendChild(addrLine(r.json.agentId, 'agent ID'));
        var links = el('div', 'actions');
        links.appendChild(link('/agents/8453/' + r.json.tokenId, 'View agent profile'));
        links.appendChild(link('https://8004scan.io/agents/base/' + r.json.tokenId, 'View on 8004scan'));
        box.appendChild(links);
        out.replaceChildren(box);
      } catch {
        showError('out-agent-card', 'Could not confirm registration. Check the activity log and the wallet’s registrations.');
      }
    },
    agent: async function (button) {
      var body = state.pendingAgentRequest;
      if (!body) {
        var m = pickedMaster();
        if (!need(m, 'out-agent', 'Pick a master certificate first.')) return;
        var key = $('presentationKey').value.trim(), agentId = $('agentId').value.trim(), manifest = null;
        var manifestInput = $('manifest').value;
        try { manifest = JSON.parse(manifestInput); } catch (e) { manifest = null; }
        if (!need(agentId, 'out-agent', 'Enter the ERC-8004 agent ID.')) { $('agentId').focus(); return; }
        if (!need(isAddr(key), 'out-agent', 'Certificant wallet must be 0x followed by 40 hex characters.')) { $('presentationKey').focus(); return; }
        if (!need(manifest && typeof manifest === 'object', 'out-agent', 'Agent manifest must be a JSON object.')) { $('manifest').focus(); return; }
        var checked = await call('POST', '/master-certificates/' + m.uid + '/manifest-profile/validate', { manifest: manifest });
        if (!checked.ok) { showError('out-agent', (checked.json.error || {}).message || 'Manifest validation failed.'); return; }
        if (!need($('manifest').value === manifestInput && pickedMaster() === m, 'out-agent', 'The manifest or assessment changed. Review it and try again.')) return;
        $('manifest-digest').textContent = 'Version ' + checked.json.codeDigest;
        if (!need($('manifest-publication-consent').checked, 'out-agent', 'Confirm publication of this manifest.')) {
          $('manifest-publication-consent').focus(); return;
        }
        body = await signed('agent', {
          masterCertificateUid: m.uid,
          report: { assessmentId: m.assessmentId, assessmentVersion: m.assessmentVersion, agentId: agentId, outcome: $('outcome').value },
          agentId: agentId, manifest: manifest, presentationKey: key, results: readResults(), expiresAt: expiresAt('agent-exp')
        });
        if (!body) { showError('out-agent', 'Signing failed. See the activity log.'); return; }
        state.pendingAgentRequest = body;
      }
      if (button) button.textContent = 'Check issuance';
      var r = await call('POST', '/agent-certificates', body);
      if (r.status === 202) {
        var pending = $('out-agent'); pending.textContent = '';
        pending.appendChild(el('p', 'help', 'Waiting for the certificate transaction to confirm.'));
        if (r.json.txHash) pending.appendChild(link(TX_SCAN + r.json.txHash, 'View transaction'));
        return;
      }
      if (r.ok || r.status < 500 || (r.json.error || {}).code === 'issuance_failed') {
        state.pendingAgentRequest = null;
        if (button) button.textContent = 'Issue agent certificate';
      }
      showWrite('out-agent', 'Agent certificate issued', r);
      if (!r.ok) return;
      state.agent = r.json.uid; store.set('agent', r.json.uid);
      $('verify-uid').value = r.json.uid;
      var out = $('out-agent'), acts = el('div', 'actions');
      out.firstChild.appendChild(addrLine(r.json.codeDigest, 'Certified version'));
      if (r.json.manifestPublication === 'published')
        acts.appendChild(link('/manifests/' + r.json.codeDigest, 'Public manifest'));
      else out.firstChild.appendChild(el('p', 'help', 'Manifest publication is pending.'));
      var go = el('button', 'btn btn-secondary btn-sm', 'Verify it now'); go.type = 'button'; go.dataset.act = 'verify-now';
      var rv = el('button', 'btn btn-danger btn-sm', 'Revoke'); rv.type = 'button'; rv.dataset.act = 'revoke-agent'; rv.dataset.danger = '1';
      acts.appendChild(go); acts.appendChild(rv);
      out.firstChild.appendChild(acts);
      renderProgress();
    },
    'revoke-agent': async function () {
      var body = await signed('revoke-agent', { uid: state.agent });
      if (!body) { showError('out-agent', 'Signing failed. See the activity log.'); return; }
      showWrite('out-agent', 'Agent certificate revoked', await call('POST', '/revocations', body));
    },
    'verify-now': async function () {
      await actions.verify();
      $('verify-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    'add-crit': async function () { critRow({}).querySelector('input').focus(); },
    'del-crit': async function (b) { b.closest('.crit').remove(); },
    'holder-certs': async function () {
      var addr = $('holder-addr').value.trim(), out = $('out-holder');
      if (!need(isAddr(addr), 'out-holder', 'Enter a valid wallet address.')) { $('holder-addr').focus(); return; }
      out.textContent = '';
      var r = await call('GET', '/holders/' + encodeURIComponent(addr) + '/certificates');
      if (!r.ok) { showError('out-holder', (r.json.error && r.json.error.message) || 'Could not load certificates. Try again.'); return; }
      var list = r.json.certificates;
      if (!list.length) { out.appendChild(emptyBox('No certificates issued to this wallet yet. The EAS indexer may lag about a minute behind.')); return; }
      out.appendChild(el('div', 'help', list.length + (list.length === 1 ? ' certificate' : ' certificates') + '. Select a row to open it.'));
      var wrap = el('div', 'tbl-wrap'), t = el('table'), thead = el('thead'), hr = el('tr'), tbody = el('tbody');
      ['Agent', 'Scope', 'Scores', 'Status', 'Issued'].forEach(function (h) { var th = el('th', '', h); th.scope = 'col'; hr.appendChild(th); });
      thead.appendChild(hr); t.appendChild(thead); t.appendChild(tbody);
      var cap = el('caption', 'sr', 'Agent certificates of ' + addr); t.appendChild(cap);
      wrap.appendChild(t); out.appendChild(wrap);
      var rows = list.map(function (c) {
        var tr = el('tr', 'row'); tr.dataset.uid = c.uid; tr.tabIndex = 0; tr.title = c.uid;
        tr.setAttribute('aria-label', 'Open certificate ' + short(c.uid));
        tr.appendChild(el('td', '', 'Loading…'));
        for (var i = 0; i < 3; i++) tr.appendChild(el('td', '', ''));
        tr.appendChild(el('td', 'num', when(c.issuedAt * 1000)));
        tbody.appendChild(tr);
        return tr;
      });
      await Promise.all(rows.map(async function (tr) {
        var res = await fetch('/certificates/' + tr.dataset.uid + '/verify');
        var v = await res.json().catch(function () { return null; });
        var td = tr.children;
        if (!res.ok || !v) { td[0].textContent = short(tr.dataset.uid); td[3].textContent = 'Not found'; return; }
        td[0].textContent = v.agent.agentId || '—';
        td[1].textContent = scopeName(v.scope);
        var sc = v.agent.results || {};
        td[2].className = 'num';
        td[2].textContent = Object.keys(sc).map(function (k) { return k + ' ' + sc[k]; }).join(', ') || '—';
        td[3].textContent = '';
        td[3].appendChild(statusBadge(v.status));
      }));
    },
    verify: async function () {
      var uid = $('verify-uid').value.trim(), scope = $('verify-scope').value, out = $('out-verify');
      if (!need(isB32(uid), 'out-verify', 'Enter the agent certificate UID (0x followed by 64 hex characters).')) { $('verify-uid').focus(); return; }
      out.textContent = '';
      var r = await call('GET', '/certificates/' + uid + '/verify' + (scope ? '?scope=' + encodeURIComponent(scope) : ''));
      if (!r.ok) { showError('out-verify', r.status === 404 ? 'No agent certificate with this UID.' : 'Verification failed (' + r.status + '). Try again.'); return; }
      var v = r.json;
      state.verified = true; renderProgress();
      var head = el('div', 'verdict'); head.appendChild(statusBadge(v.status));
      if (v.failedLink) head.appendChild(el('span', 'muted', 'at ' + LINK[v.failedLink].toLowerCase()));
      out.appendChild(head);
      if (v.reason) out.appendChild(el('div', 'help', v.reason));
      var info = el('div', 'tbl-wrap'), t = el('table'), tb = el('tbody');
      [['Agent', v.agent.agentId || '—'], ['Certified version', v.agent.codeDigest || '—'], ['Scope', scopeName(v.scope)],
       ['Assessment', v.assessment ? v.assessment.id + ' v' + v.assessment.version : '—'],
       ['Issuer', v.issuer || '—'], ['Certificant', v.agent.presentationKey]].forEach(function (p) {
        var tr = el('tr'), th = el('th', '', p[0]); th.scope = 'row';
        var td = el('td', /^0x/.test(p[1]) ? 'mono' : '', p[1]);
        tr.appendChild(th); tr.appendChild(td); tb.appendChild(tr);
      });
      t.appendChild(tb); info.appendChild(t); out.appendChild(info);
      out.appendChild(el('p', 'help', 'This certificate covers the version shown above. Changes to code or settings in its manifest require a new assessment.'));
      if (v.agent.manifestMatches === true) out.appendChild(link('/manifests/' + v.agent.codeDigest, 'Download verified manifest'));
      else if (v.agent.manifestMatches === false) out.appendChild(el('p', 'help', 'The published manifest does not match this certificate.'));
      var crit = (v.assessment && v.assessment.criteria) || [], res = v.agent.results || {};
      if (crit.length) {
        var w = el('div', 'tbl-wrap'), st = el('table'), thead = el('thead'), hr = el('tr'), body = el('tbody');
        ['Field', 'Score', 'Range'].forEach(function (h) { var th = el('th', '', h); th.scope = 'col'; hr.appendChild(th); });
        thead.appendChild(hr); st.appendChild(thead);
        crit.forEach(function (c) {
          var tr = el('tr');
          tr.appendChild(el('td', '', c.title || c.key));
          tr.appendChild(el('td', 'num', res[c.key] === undefined ? '—' : String(res[c.key])));
          tr.appendChild(el('td', 'num', (c.min !== undefined ? c.min : '…') + ' – ' + (c.max !== undefined ? c.max : '…')));
          body.appendChild(tr);
        });
        st.appendChild(body); w.appendChild(st); out.appendChild(w);
      }
      var ul = el('ul', 'chain'); ul.setAttribute('aria-label', 'Certificate chain');
      ['accreditation', 'master', 'agent'].forEach(function (k) {
        var l = v.chain[k], bad = v.failedLink === k || !l || (l && l.revokedAt);
        var li = el('li', bad ? 'fail' : '');
        var ic = svg(bad ? 'x' : 'check'); ic.className = 'ic'; li.appendChild(ic);
        var txt = el('div');
        txt.appendChild(el('div', '', LINK[k] + ' · ' + (!l ? 'missing' : l.revokedAt ? 'revoked' : v.failedLink === k ? 'failed' : 'in force')));
        if (l) txt.appendChild(link(EAS_SCAN + l.uid, short(l.uid)));
        li.appendChild(txt);
        ul.appendChild(li);
      });
      out.appendChild(ul);
    },
    signout: async function () {
      state.token = ''; state.signedIn = false; store.set('token', '');
      $('token').value = ''; $('signin-form').hidden = false; $('signed').hidden = true;
      log('Signed out.');
    }
  };

  async function connect() {
    state.token = $('token').value.trim();
    if (!state.token) { $('token').focus(); return; }
    var r = await call('GET', '/stand/info', undefined, true);
    if (!r.ok) { log('The admin token was not accepted.'); $('token').setAttribute('aria-invalid', 'true'); $('token').focus(); return; }
    $('token').removeAttribute('aria-invalid');
    store.set('token', state.token);
    state.signedIn = true; state.holder = r.json.holder; state.demoIssuer = r.json.issuer;
    $('signin-form').hidden = true; $('signed').hidden = false;
    $('addr-licensr').textContent = r.json.licensr;
    $('addr-holder').textContent = r.json.holder;
    if (!$('acc-issuer').value) $('acc-issuer').value = state.wallet || r.json.issuer;
    if (!$('presentationKey').value) $('presentationKey').value = r.json.holder;
    if (!$('agentId').value) $('agentId').value = store.get('agent-card-' + r.json.holder);
    if (!$('holder-addr').value) $('holder-addr').value = r.json.holder;
    log('Signed in.');
    renderIssuer();
  }

  /* ---------- wiring ---------- */
  $('manifest').addEventListener('input', function () {
    $('manifest-digest').textContent = '';
    $('manifest-publication-consent').checked = false;
  });
  function busy(b, on) { if (!b) return; b.setAttribute('aria-busy', on ? 'true' : 'false'); b.disabled = on; }
  async function run(fn, b) {
    if (!state.signedIn && fn !== connect && b && b.dataset.act !== 'verify' && b.dataset.act !== 'verify-now') {
      log('Sign in with the admin token first.'); $('token').focus(); return;
    }
    busy(b, true);
    try { await fn(b); } catch (e) { log('Error: ' + (e && e.message ? e.message : e)); } finally { busy(b, false); }
  }
  // Destructive buttons need a second click within 4 s.
  function armed(b) {
    if (!b.dataset.danger) return true;
    if (b.classList.contains('armed')) return true;
    var label = b.textContent;
    b.classList.add('armed'); b.textContent = 'Confirm revoke';
    setTimeout(function () { if (b.isConnected) { b.classList.remove('armed'); b.textContent = label; } }, 4000);
    return false;
  }
  var FORM_ACT = { 'signin-form': null, 'acc-form': 'accredit', 'master-form': 'master', 'agent-form': 'agent', 'agent-card-form': 'agent-card', 'holder-form': 'holder-certs', 'verify-form': 'verify' };
  document.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target, b = f.querySelector('button[type=submit]');
    if (b && b.disabled) return;
    if (f.id === 'signin-form') { run(connect, b); return; }
    var act = FORM_ACT[f.id];
    if (act) run(actions[act], b);
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-act]');
    if (b && b.type !== 'submit') {
      if (!armed(b)) return;
      run(actions[b.dataset.act], b);
      return;
    }
    var tr = ev.target.closest('tr.row');
    if (tr) openRow(tr);
  });
  document.addEventListener('keydown', function (ev) {
    var tr = ev.target.closest && ev.target.closest('tr.row');
    if (tr && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); openRow(tr); }
  });
  function openRow(tr) {
    $('verify-uid').value = tr.dataset.uid;
    $('verify-scope').value = '';
    run(actions.verify, $('verify-form').querySelector('button[type=submit]')).then(function () {
      $('verify-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* ---------- init ---------- */
  document.querySelectorAll('.scope-select').forEach(function (sel) {
    if (sel.dataset.empty) sel.appendChild(new Option(sel.dataset.empty, ''));
    SCOPES.forEach(function (sc) { sel.appendChild(new Option(sc[1], sc[0])); });
  });
  document.querySelectorAll('.exp-select').forEach(function (sel) {
    EXPIRY.forEach(function (e) { sel.appendChild(new Option(e[1], e[0])); });
  });
  [{ key: 'security', title: 'Security', min: 7, max: 10 }, { key: 'accuracy', title: 'Answer accuracy', min: 80, max: 100 }].forEach(critRow);
  $('master-acc').addEventListener('change', syncMasterScope);
  $('assessmentHash').value = hex('9');
  $('manifest').value = JSON.stringify({
    model: { provider: 'anthropic', snapshot: 'claude-sonnet-5-5' }, systemPromptHash: hex('1'),
    tools: [{ name: 'search', version: '1.0' }], knowledge: [], orchestrationHash: hex('2'), config: {}, permissions: []
  }, null, 2);
  if (window.ethereum && window.ethereum.on) window.ethereum.on('accountsChanged', function (a) {
    if (state.wallet) { state.wallet = a[0] || ''; renderIssuer(); }
  });
  $('verify-uid').value = state.agent;
  renderIssuer();
  $('token').value = state.token;
  if (state.token) run(connect, $('connect'));
})();
</script>
</body>
</html>`;
