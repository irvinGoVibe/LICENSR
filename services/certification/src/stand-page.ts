// Demo stand page (see stand.ts). Kept inline so the Vercel function needs no static files.
// Client script avoids template literals on purpose: the page itself is one.
export const STAND_PAGE = String.raw`<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Licensr — стенд сертификации</title>
<style>
  :root {
    --bg: #f4f2ec; --panel: #fffdf8; --ink: #1c1b18; --muted: #6d6a61; --line: #dcd7ca;
    --accent: #1f4f46; --accent-ink: #ffffff; --ok: #1d6b3a; --ok-bg: #dff1e3;
    --bad: #a12b1f; --bad-bg: #f8dfda; --warn: #8a5a00; --warn-bg: #f7e8c4; --code: #efece3;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #15171a; --panel: #1d2024; --ink: #ecebe6; --muted: #9a9890; --line: #33373d;
      --accent: #7fc8b6; --accent-ink: #10201c; --ok: #8fd6a4; --ok-bg: #1d3526;
      --bad: #f0a096; --bad-bg: #40211d; --warn: #e9c46a; --warn-bg: #3b3017; --code: #26292e;
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.45 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
  header { padding: 20px 24px 8px; display: flex; flex-wrap: wrap; gap: 12px 24px; align-items: end; justify-content: space-between; }
  h1 { margin: 0; font-size: 22px; letter-spacing: -0.01em; }
  header p { margin: 4px 0 0; color: var(--muted); max-width: 60ch; }
  .token { display: flex; gap: 8px; align-items: center; }
  main { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; padding: 16px 24px; }
  @media (max-width: 980px) { main { grid-template-columns: 1fr; padding: 16px; } header { padding: 16px 16px 4px; } }
  section { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 16px; min-width: 0; }
  .role { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); }
  h2 { margin: 2px 0 2px; font-size: 18px; }
  .addr, .uid { font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; word-break: break-all; color: var(--muted); }
  h3 { margin: 18px 0 8px; font-size: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
  label { display: block; font-size: 12px; color: var(--muted); margin: 8px 0 3px; }
  input, select { width: 100%; padding: 7px 9px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--ink); font: inherit; }
  input.mono { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; }
  button { margin-top: 12px; padding: 8px 12px; border: 1px solid var(--accent); border-radius: 6px; background: var(--accent); color: var(--accent-ink); font: inherit; font-weight: 600; cursor: pointer; }
  button.ghost { background: transparent; color: var(--bad); border-color: var(--bad); font-weight: 500; }
  button:disabled { opacity: 0.5; cursor: wait; }
  button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  .out { margin-top: 10px; font-size: 13px; }
  .out a { color: var(--accent); }
  .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-weight: 700; font-size: 13px; }
  .valid { background: var(--ok-bg); color: var(--ok); }
  .invalid { background: var(--bad-bg); color: var(--bad); }
  .soft { background: var(--warn-bg); color: var(--warn); }
  .links { list-style: none; padding: 0; margin: 10px 0 0; }
  .links li { padding: 8px 10px; border-left: 3px solid var(--ok); background: var(--code); margin-bottom: 6px; border-radius: 0 6px 6px 0; font-size: 13px; }
  .links li.fail { border-left-color: var(--bad); }
  .err { color: var(--bad); }
  #log { margin: 0 24px 32px; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 16px; }
  #log h3 { border: 0; padding: 0; margin: 0 0 8px; }
  #log pre { margin: 0; max-height: 320px; overflow: auto; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre-wrap; word-break: break-all; }
  @media (max-width: 980px) { #log { margin: 0 16px 24px; } }
</style>
</head>
<body>
<header>
  <div>
    <h1>Стенд сертификации Licensr</h1>
    <p>Три роли, одна цепочка: аккредитация → мастер-сертификат → сертификат агента → проверка. Записи идут в EAS на Base mainnet: они настоящие и остаются навсегда.</p>
  </div>
  <div class="token">
    <input id="token" type="password" placeholder="ADMIN_TOKEN" aria-label="ADMIN_TOKEN" autocomplete="off">
    <button id="connect" style="margin:0">Войти</button>
  </div>
</header>

<main>
  <section>
    <div class="role">Аккредитатор</div>
    <h2>Licensr</h2>
    <div class="addr" id="addr-licensr">—</div>

    <h3>1. Аккредитовать эмитента</h3>
    <label for="methodologyId">Методология</label><input id="methodologyId" value="demo-methodology">
    <label for="acc-scope">Область</label><input id="acc-scope" value="demo-scope">
    <label for="acc-exp">Срок действия, Unix-секунды (0 — бессрочно)</label><input id="acc-exp" value="0" inputmode="numeric">
    <button data-act="accredit">Аккредитовать</button>
    <div class="out" id="out-acc"></div>
    <button class="ghost" data-act="revoke-acc">Отозвать аккредитацию</button>
  </section>

  <section>
    <div class="role">Эмитент</div>
    <h2>Орган сертификации</h2>
    <div class="addr" id="addr-issuer">—</div>

    <h3>2. Выпустить мастер-сертификат</h3>
    <label for="assessmentId">Аттестация</label><input id="assessmentId" value="demo-assessment">
    <label for="assessmentVersion">Версия</label><input id="assessmentVersion" value="1.0">
    <label for="master-scope">Область</label><input id="master-scope" value="demo-scope">
    <button data-act="master">Выпустить мастер-сертификат</button>
    <div class="out" id="out-master"></div>
    <button class="ghost" data-act="revoke-master">Отозвать мастер-сертификат</button>

    <h3>3. Выдать сертификат агенту</h3>
    <label for="agentId">Агент</label><input id="agentId" value="demo-agent">
    <label for="outcome">Исход отчёта</label>
    <select id="outcome"><option value="passed">passed — пройдено</option><option value="failed">failed — не пройдено</option></select>
    <button data-act="agent">Выдать сертификат агенту</button>
    <div class="out" id="out-agent"></div>
    <button class="ghost" data-act="revoke-agent">Отозвать сертификат агента</button>
  </section>

  <section>
    <div class="role">Сертификант</div>
    <h2>Владелец агента</h2>
    <div class="addr" id="addr-holder">—</div>

    <h3>4. Проверить сертификат</h3>
    <label for="verify-uid">UID сертификата агента</label><input id="verify-uid" class="mono" placeholder="0x…">
    <label for="verify-scope">Область для проверки (необязательно)</label><input id="verify-scope" placeholder="как в аккредитации">
    <button data-act="verify">Проверить</button>
    <div class="out" id="out-verify"></div>
  </section>
</main>

<div id="log"><h3>Журнал вызовов API</h3><pre id="log-pre">Введите ADMIN_TOKEN и нажмите «Войти».</pre></div>

<script>
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var store = {
    get: function (k) { try { return localStorage.getItem('stand.' + k) || ''; } catch (e) { return ''; } },
    set: function (k, v) { try { localStorage.setItem('stand.' + k, v); } catch (e) {} }
  };
  var state = { token: store.get('token'), holder: '', acc: store.get('acc'), master: store.get('master'), agent: store.get('agent') };
  var EAS_SCAN = 'https://base.easscan.org/attestation/view/';
  var TX_SCAN = 'https://basescan.org/tx/';
  var STATUS = { valid: 'Действителен', revoked: 'Отозван', expired: 'Истёк', out_of_scope: 'Вне области', invalid_chain: 'Цепочка недействительна' };
  var LINK = { accreditation: 'Аккредитация', master: 'Мастер-сертификат', agent: 'Сертификат агента' };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function link(href, text) { var a = el('a', '', text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }
  function hex(ch) { return '0x' + new Array(65).join(ch); }
  function log(line) {
    var pre = $('log-pre');
    pre.textContent = line + '\n' + pre.textContent;
  }

  async function call(method, path, body, admin) {
    var headers = { 'content-type': 'application/json' };
    if (admin) headers.authorization = 'Bearer ' + state.token;
    var res = await fetch(path, { method: method, headers: headers, body: body === undefined ? undefined : JSON.stringify(body) });
    var json = await res.json().catch(function () { return {}; });
    log(new Date().toLocaleTimeString() + '  ' + method + ' ' + path + ' → ' + res.status + '\n' + JSON.stringify(json, null, 1) + '\n');
    return { ok: res.ok, status: res.status, json: json };
  }

  function showWrite(outId, title, r) {
    var out = $(outId);
    out.textContent = '';
    if (!r.ok) {
      var e = r.json.error || {};
      out.appendChild(el('div', 'err', 'Отказ ' + r.status + ' · ' + (e.code || '') + ': ' + (e.message || 'нет ответа')));
      return;
    }
    out.appendChild(el('div', '', title));
    out.appendChild(el('div', 'uid', r.json.uid));
    var links = el('div', '');
    links.appendChild(link(EAS_SCAN + r.json.uid, 'запись в EAS'));
    links.appendChild(document.createTextNode(' · '));
    links.appendChild(link(TX_SCAN + r.json.txHash, 'транзакция'));
    out.appendChild(links);
  }
  function showStored(outId, title, uid) {
    if (!uid) return;
    var out = $(outId);
    out.textContent = '';
    out.appendChild(el('div', '', title));
    out.appendChild(el('div', 'uid', uid));
    out.appendChild(link(EAS_SCAN + uid, 'запись в EAS'));
  }
  function need(uid, what) {
    if (!uid) { log('Сначала нужен шаг: ' + what + '\n'); return false; }
    return true;
  }
  function remember(k, uid) { state[k] = uid; store.set(k, uid); }

  async function signed(kind, fields) {
    var s = await call('POST', '/stand/sign', { kind: kind, fields: fields }, true);
    return s.ok ? s.json : null;
  }

  var actions = {
    accredit: async function () {
      var r = await call('POST', '/accreditations', {
        issuer: $('addr-issuer').textContent, methodologyId: $('methodologyId').value,
        scope: $('acc-scope').value, expiresAt: Number($('acc-exp').value) || 0
      }, true);
      showWrite('out-acc', 'Аккредитация выдана', r);
      if (r.ok) remember('acc', r.json.uid);
    },
    'revoke-acc': async function () {
      if (!need(state.acc, 'аккредитация')) return;
      var r = await call('POST', '/accreditations/' + state.acc + '/revoke', {}, true);
      showWrite('out-acc', 'Аккредитация отозвана', r);
    },
    master: async function () {
      if (!need(state.acc, 'аккредитация')) return;
      var body = await signed('master', {
        accreditationUid: state.acc, assessmentId: $('assessmentId').value, assessmentVersion: $('assessmentVersion').value,
        assessmentHash: hex('9'), scope: $('master-scope').value, expiresAt: 0
      });
      if (!body) return;
      var r = await call('POST', '/master-certificates', body);
      showWrite('out-master', 'Мастер-сертификат выпущен', r);
      if (r.ok) remember('master', r.json.uid);
    },
    'revoke-master': async function () {
      if (!need(state.master, 'мастер-сертификат')) return;
      var body = await signed('revoke-master', { uid: state.master });
      if (body) showWrite('out-master', 'Мастер-сертификат отозван', await call('POST', '/revocations', body));
    },
    agent: async function () {
      if (!need(state.master, 'мастер-сертификат')) return;
      var agentId = $('agentId').value, digest = hex('8');
      var body = await signed('agent', {
        masterCertificateUid: state.master,
        report: { assessmentId: $('assessmentId').value, assessmentVersion: $('assessmentVersion').value, agentId: agentId, codeDigest: digest, outcome: $('outcome').value },
        agentId: agentId, codeDigest: digest, presentationKey: state.holder, expiresAt: 0
      });
      if (!body) return;
      var r = await call('POST', '/agent-certificates', body);
      showWrite('out-agent', 'Сертификат агента выдан', r);
      if (r.ok) { remember('agent', r.json.uid); $('verify-uid').value = r.json.uid; }
    },
    'revoke-agent': async function () {
      if (!need(state.agent, 'сертификат агента')) return;
      var body = await signed('revoke-agent', { uid: state.agent });
      if (body) showWrite('out-agent', 'Сертификат агента отозван', await call('POST', '/revocations', body));
    },
    verify: async function () {
      var uid = $('verify-uid').value.trim(), scope = $('verify-scope').value.trim();
      var out = $('out-verify');
      out.textContent = '';
      if (!uid) { out.appendChild(el('div', 'err', 'Укажите UID сертификата агента.')); return; }
      var r = await call('GET', '/certificates/' + uid + '/verify' + (scope ? '?scope=' + encodeURIComponent(scope) : ''));
      if (!r.ok) { out.appendChild(el('div', 'err', 'Сертификат не найден (' + r.status + ').')); return; }
      var v = r.json;
      out.appendChild(el('span', 'badge ' + (v.status === 'valid' ? 'valid' : v.status === 'out_of_scope' ? 'soft' : 'invalid'), STATUS[v.status] || v.status));
      if (v.reason) out.appendChild(el('div', '', v.reason));
      out.appendChild(el('div', '', 'Агент: ' + (v.agent.agentId || '—') + ' · область: ' + (v.scope || '—')));
      out.appendChild(el('div', 'addr', 'Ключ предъявления: ' + v.agent.presentationKey));
      var ul = el('ul', 'links');
      ['accreditation', 'master', 'agent'].forEach(function (k) {
        var l = v.chain[k], li = el('li', v.failedLink === k ? 'fail' : '');
        var note = !l ? 'нет записи' : l.revokedAt ? 'отозвано' : 'в силе';
        li.appendChild(el('div', '', LINK[k] + ' — ' + note));
        if (l) li.appendChild(link(EAS_SCAN + l.uid, l.uid.slice(0, 18) + '…'));
        ul.appendChild(li);
      });
      out.appendChild(ul);
    }
  };

  async function connect() {
    state.token = $('token').value.trim();
    var r = await call('GET', '/stand/info', undefined, true);
    if (!r.ok) { log('Токен не подошёл.\n'); return; }
    store.set('token', state.token);
    state.holder = r.json.holder;
    $('addr-licensr').textContent = r.json.licensr;
    $('addr-issuer').textContent = r.json.issuer;
    $('addr-holder').textContent = r.json.holder;
  }

  document.addEventListener('click', async function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    var fn = b.id === 'connect' ? connect : actions[b.dataset.act];
    if (!fn) return;
    b.disabled = true;
    try { await fn(); } catch (e) { log('Ошибка: ' + e.message + '\n'); } finally { b.disabled = false; }
  });

  $('token').value = state.token;
  $('verify-uid').value = state.agent;
  showStored('out-acc', 'Последняя аккредитация', state.acc);
  showStored('out-master', 'Последний мастер-сертификат', state.master);
  showStored('out-agent', 'Последний сертификат агента', state.agent);
  if (state.token) connect();
})();
</script>
</body>
</html>`;
