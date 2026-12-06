// Minimal CDP driver (Node 24 global WebSocket). Usage: node cdp.mjs <scenario> <outdir>
import {spawn} from "node:child_process";
import {writeFileSync, mkdirSync} from "node:fs";

const [, , scenario = "all", OUT = "."] = process.argv;
mkdirSync(OUT, {recursive: true});
const BASE = "http://localhost:3217";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9300 + Math.floor(Math.random() * 500);
const extra = scenario === "reduced-flag" ? ["--force-prefers-reduced-motion"] : [];
const proc = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, "--no-first-run", "--no-default-browser-check", `--user-data-dir=/tmp/cdp-${port}`, "--hide-scrollbars", ...extra, "about:blank"], {stdio: "ignore"});
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function target() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = list.find(t => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error("no chrome");
}

const ws = new WebSocket(await target());
await new Promise(r => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
const listeners = [];
ws.addEventListener("message", ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  } else if (m.method) listeners.forEach(l => l(m));
});
const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, m => (m.error ? rej(new Error(method + ": " + m.error.message)) : res(m.result)));
    ws.send(JSON.stringify({id: i, method, params}));
  });
const evaluate = async expr => (await send("Runtime.evaluate", {expression: expr, returnByValue: true, awaitPromise: true})).result.value;
const shot = async (name, clip) => {
  const r = await send("Page.captureScreenshot", {format: "png", ...(clip ? {clip: {...clip, scale: 1}} : {})});
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.data, "base64"));
  return name;
};
const rectOf = async sel =>
  evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height}})()`);
async function load(url, {w = 1440, h = 900, reduced = false, dark = false} = {}) {
  await send("Emulation.setDeviceMetricsOverride", {width: w, height: h, deviceScaleFactor: 1, mobile: false});
  await send("Emulation.setEmulatedMedia", {features: [...(scenario === "reduced-flag" ? [] : [{name: "prefers-reduced-motion", value: reduced ? "reduce" : "no-preference"}]), {name: "prefers-color-scheme", value: dark ? "dark" : "light"}]});
  const loaded = new Promise(r => {
    const l = m => {
      if (m.method === "Page.loadEventFired") {
        listeners.splice(listeners.indexOf(l), 1);
        r();
      }
    };
    listeners.push(l);
  });
  await send("Page.navigate", {url});
  await loaded;
}

await send("Page.enable");
await send("Runtime.enable");
await send("Animation.enable");
const anims = [];
listeners.push(m => {
  if (m.method === "Animation.animationStarted") {
    const a = m.params.animation;
    anims.push({name: a.name, type: a.type, duration: a.source?.duration, delay: a.source?.delay, easing: a.source?.easing, props: (a.source?.keyframesRule?.keyframes || []).map(k => k.style).join(" | ")});
  }
});
const report = {};
const st = sel => evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});return e&&e.getAttribute('data-motion-state')})()`);
const logVis = sel => evaluate(`(()=>{const l=document.querySelector(${JSON.stringify(sel)});return [...l.children].filter(li=>getComputedStyle(li).opacity==='1').length+'/'+l.children.length+' '+l.getAttribute('data-motion-state')})()`);
try {
  if (scenario === "fixes" || scenario === "f1") {
    // F1: stamp cell ~92% visible (bottom 8% below the fold) must still play
    await load(BASE + "/motion", {w: 1440, h: 900});
    await sleep(400);
    await evaluate(`(()=>{const c=document.querySelector('[data-motion~=stamp]').parentElement;const r=c.getBoundingClientRect();scrollTo(0,scrollY+r.bottom-innerHeight-r.height*0.08)})()`);
    await sleep(1800);
    report.f1_stamp = await evaluate(`(()=>{const w=document.querySelector('[data-motion~=stamp]');const c=w.parentElement.getBoundingClientRect();return {visibleShare:+((innerHeight-c.top)/c.height).toFixed(3),state:w.getAttribute('data-motion-state'),opacity:getComputedStyle(w).opacity}})()`);

    if (scenario === "f1") throw new Error("f1 only");
    // F2 + F8: page dark, light panel; and page light, dark panel
    for (const page of ["dark", "light"]) {
      await evaluate(`document.documentElement.dataset.theme='${page}';void 0`);
      const panel = page === "dark" ? "light" : "dark";
      const b = await evaluate(`(()=>{const e=document.querySelector('[data-theme=${panel}] .button.secondary');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await send("Input.dispatchMouseEvent", {type: "mouseMoved", x: b.x, y: b.y});
      await sleep(400);
      report[`f2_page_${page}_panel_${panel}`] = await evaluate(`(()=>{const e=document.querySelector('[data-theme=${panel}] .button.secondary');return {text:getComputedStyle(e).color,fill:getComputedStyle(e,'::before').backgroundColor,panelBg:getComputedStyle(e.closest('[data-theme]')).backgroundColor}})()`);
      await send("Input.dispatchMouseEvent", {type: "mouseMoved", x: 2, y: 2});
      report[`f8_page_${page}_panel_${panel}_logo`] = await evaluate(`(()=>{const i=document.querySelector('[data-theme=${panel}] [data-motion~=logo-intro] img');return i.getAttribute('src').split('/').pop()+' display='+getComputedStyle(i).display})()`);
    }
    await evaluate(`document.documentElement.dataset.theme='light';void 0`);

    // F4: after the intro, a theme switch must not re-clip the lockup
    await load(BASE + "/motion", {w: 1440, h: 900});
    await sleep(2000);
    report.f4_flag_after_intro = await evaluate(`String(document.querySelector('[data-motion~=logo-intro]').closest('[data-m-intro]'))`);
    await evaluate(`document.querySelector('.theme-toggle').click()`);
    await sleep(400);
    report.f4_after_theme = await evaluate(`(()=>{const i=document.querySelector('[data-theme=light] [data-motion~=logo-intro] img');const m=document.querySelector('[data-theme=light] .m-logo-mark');return {imgClip:getComputedStyle(i).clipPath,overlayOpacity:getComputedStyle(m).opacity}})()`);

    // F5: two replays 1s apart, second run must take the full 2.56s
    await load(BASE + "/motion", {w: 1440, h: 900});
    await evaluate(`document.querySelector('[data-motion~=assessment-log]').scrollIntoView({block:'center'});void 0`);
    await sleep(3000);
    const replay = `document.querySelector('[data-motion~=assessment-log]').closest('[data-replay-scope]').querySelector('button').click()`;
    await evaluate(replay);
    await sleep(1000);
    await evaluate(replay);
    await sleep(1700);
    report.f5_at_1700ms = await logVis('[data-motion~=assessment-log]');
    await sleep(1100);
    report.f5_at_2800ms = await logVis('[data-motion~=assessment-log]');

    // F6 + F7: synthetic 20-line log and a 6000ms group request
    await evaluate(`(()=>{const sec=document.createElement('section');sec.style.minHeight='600px';sec.innerHTML='<ol class="assessment" id="t20" data-motion="assessment-log" data-motion-repeat>'+Array.from({length:20},(_,i)=>'<li><span>'+(i+1)+'</span><span>Sample line</span><span>Sample</span></li>').join('')+'</ol><div data-motion-group data-motion-group-dur="6000"><span id="t7" data-motion="line" style="display:inline-block">⟶</span></div>';document.querySelector('main').appendChild(sec)})()`);
    await sleep(200);
    await evaluate(`document.getElementById('t20').scrollIntoView({block:'start'});void 0`);
    await sleep(300);
    report.f6_delays = await evaluate(`[...document.querySelectorAll('#t20 li')].slice(14).map(li=>getComputedStyle(li).animationDelay).join(' ')`);
    report.f6_step = await evaluate(`document.getElementById('t20').style.getPropertyValue('--m-log-step')`);
    report.f7_line_dur = await evaluate(`document.getElementById('t7').style.getPropertyValue('--m-line-dur')`);
    await sleep(4700);
    report.f6_end = await logVis('#t20');

    // F3: Proof tabs, switch Passed -> Failed while the log plays
    await load(BASE + "/proof", {w: 1440, h: 900});
    await sleep(500);
    const sel = 'ol[data-motion~=assessment-log]';
    await evaluate(`document.querySelector('${sel}').scrollIntoView({block:'center'});void 0`);
    await sleep(700);
    report.f3_before = await logVis(sel);
    await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Failed').click()`);
    await sleep(150);
    report.f3_after_switch = await logVis(sel);
    await shot("review-f3-proof-failed-tab", {x: 0, y: await evaluate(`scrollY`), width: 1440, height: 900});
    await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Passed').click()`);
    await sleep(150);
    report.f3_back_to_passed = await logVis(sel);

    // Home: intro flag cleared after it runs
    await load(BASE + "/", {w: 1440, h: 900});
    report.home_flag_t0 = await evaluate(`String(document.documentElement.getAttribute('data-m-intro'))`);
    await sleep(2000);
    report.home_flag_2s = await evaluate(`String(document.documentElement.getAttribute('data-m-intro'))`);

    // Route transition still fine
    await load(BASE + "/motion", {w: 1440, h: 900});
    await sleep(600);
    const hb = await rectOf(".header");
    await evaluate(`document.querySelector('.desktop-nav a[href="/proof"]').click()`);
    await sleep(40);
    report.route_vt = await evaluate(`document.documentElement.matches(':active-view-transition')`);
    await sleep(800);
    report.route = (await evaluate("location.pathname")) + " headerSame=" + (JSON.stringify(hb) === JSON.stringify(await rectOf(".header")));
  }

  if (scenario === "nojs") {
    await send("Emulation.setScriptExecutionDisabled", {value: true});
    for (const path of ["/motion", "/proof", "/"]) {
      await load(BASE + path, {w: 1440, h: 900});
      await sleep(300);
      report["nojs" + path] = await evaluate(`[...document.querySelectorAll('[data-motion~=stamp],[data-motion~=line],[data-motion~=assessment-log] li')].map(e=>{const c=getComputedStyle(e);return c.opacity+'|'+c.clipPath+'|'+c.transform}).filter((v,i,a)=>a.indexOf(v)===i).join(' ; ')+' htmlClass='+document.documentElement.className`);
    }
    const fullH = await evaluate("document.documentElement.scrollHeight");
    await load(BASE + "/motion", {w: 1440, h: 900});
    await send("Emulation.setDeviceMetricsOverride", {width: 1440, height: fullH, deviceScaleFactor: 1, mobile: false});
    await sleep(300);
    await shot("review-nojs-motion-full");
  }

  if (scenario === "reduced") {
    for (const path of ["/motion", "/proof"]) {
      await load(BASE + path, {w: 1440, h: 900, reduced: true});
      await sleep(300);
      report["reduced" + path] = await evaluate(`[...document.querySelectorAll('[data-motion~=stamp],[data-motion~=line],[data-motion~=assessment-log] li')].map(e=>{const c=getComputedStyle(e);return c.opacity+'|'+c.clipPath+'|'+c.transform}).filter((v,i,a)=>a.indexOf(v)===i).join(' ; ')+' running='+document.getAnimations().length`);
    }
  }
} finally {
  writeFileSync(`${OUT}/review-${scenario}.json`, JSON.stringify(report, null, 2));
  ws.close();
  proc.kill();
}
console.log(JSON.stringify(report, null, 1));
