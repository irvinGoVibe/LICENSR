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

try {
  if (scenario === "demo" || scenario === "all") {
    // 10x slower so mid frames are catchable
    await load(BASE + "/motion", {w: 1440, h: 1000});
    await send("Animation.setPlaybackRate", {playbackRate: 0.1});
    // scroll each card into view and snapshot mid-motion
    for (const [label, sel] of [["line", ".steps"], ["stamp", "[data-motion~=stamp]"], ["log", "[data-motion~=assessment-log]"]]) {
      await send("Animation.setPlaybackRate", {playbackRate: label === "log" ? 1 : 0.1});
      await evaluate(`document.querySelectorAll(${JSON.stringify(sel)}).forEach((e,i)=>{if(i===0)e.scrollIntoView({block:'center'})});void 0`);
      await sleep(80);
      const y = await evaluate("scrollY");
      await sleep(label === "log" ? 1300 : label === "stamp" ? 5500 : 3000);
      await shot(`demo-${label}-mid`, {x: 0, y, width: 1440, height: 1000});
      await sleep(label === "log" ? 2500 : label === "stamp" ? 8000 : 4000);
      await shot(`demo-${label}-end`, {x: 0, y: await evaluate("scrollY"), width: 1440, height: 1000});
    }
    report.demoStates = await evaluate(`[...document.querySelectorAll('[data-motion]')].map(e=>e.getAttribute('data-motion')+':'+(e.getAttribute('data-motion-state')||'-'))`);
    await send("Animation.setPlaybackRate", {playbackRate: 1});
    // logo intro mid frame via replay at 0.1x
    await evaluate(`document.querySelector('[data-motion~=logo-intro]').scrollIntoView({block:'center'});void 0`);
    await sleep(100);
    await send("Animation.setPlaybackRate", {playbackRate: 0.1});
    await evaluate(`(()=>{const c=document.querySelector('[data-m-intro]');c.removeAttribute('data-m-intro');void c.offsetWidth;c.setAttribute('data-m-intro','play')})()`);
    const lr = await rectOf("[data-motion~=logo-intro]");
    const lr2 = await evaluate(`(()=>{const e=document.querySelectorAll('[data-motion~=logo-intro]')[1];const r=e.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height}})()`);
    const pad = c => ({x: c.x - 8, y: c.y - 8, width: c.width + 16, height: c.height + 16});
    for (const t of [2000, 5000, 8000, 11500]) {
      await sleep(t - (t === 2000 ? 0 : [2000, 5000, 8000, 11500][[2000, 5000, 8000, 11500].indexOf(t) - 1]));
      await shot(`demo-logo-light-${t / 10}ms`, pad(lr));
    }
    await sleep(5000);
    await shot(`demo-logo-light-end`, pad(lr));
    await send("Animation.setPlaybackRate", {playbackRate: 1});
    // full page at rest
    const fullH = await evaluate("document.documentElement.scrollHeight");
    await send("Emulation.setDeviceMetricsOverride", {width: 1440, height: fullH, deviceScaleFactor: 1, mobile: false});
    await sleep(500);
    await shot("demo-full-final");
  }


  if (scenario === "hover") {
    await load(BASE + "/motion", {w: 1440, h: 900});
    await sleep(600);
    const b = await evaluate(`(()=>{const e=document.querySelector('.button.secondary');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
    await sleep(200);
    const clip = {x: b.x - 160, y: b.y - 12 + (await evaluate("scrollY")), width: b.w + 180, height: b.h + 24};
    await shot("hover-rest", clip);
    await send("Animation.setPlaybackRate", {playbackRate: 0.05});
    await send("Input.dispatchMouseEvent", {type: "mouseMoved", x: b.x + b.w / 2, y: b.y + b.h / 2});
    await sleep(700);
    await shot("hover-secondary-mid", clip);
    await sleep(3500);
    await shot("hover-secondary-end", clip);
    await send("Animation.setPlaybackRate", {playbackRate: 1});
    report.hoverArrow = await evaluate(`getComputedStyle(document.querySelector('.button.secondary > [aria-hidden]')).transform`);
  }

  if (scenario === "click-skip" || scenario === "all") {
    await load(BASE + "/motion", {w: 1440, h: 1000});
    await evaluate(`document.querySelector('[data-motion~=assessment-log]').scrollIntoView({block:'center'});void 0`);
    await sleep(500); // ~1-2 lines in
    const before = await evaluate(`(()=>{const l=document.querySelector('[data-motion~=assessment-log]');return {state:l.getAttribute('data-motion-state'),visible:[...l.children].filter(li=>getComputedStyle(li).opacity==='1').length,total:l.children.length}})()`);
    await evaluate(`document.querySelector('[data-motion~=assessment-log] li').click()`);
    await sleep(50);
    const after = await evaluate(`(()=>{const l=document.querySelector('[data-motion~=assessment-log]');return {state:l.getAttribute('data-motion-state'),visible:[...l.children].filter(li=>getComputedStyle(li).opacity==='1').length,total:l.children.length}})()`);
    report.clickSkip = {before, after};
  }

  if (scenario === "route" || scenario === "all") {
    await load(BASE + "/motion", {w: 1440, h: 900});
    await sleep(800);
    const hdrBefore = await rectOf(".header");
    anims.length = 0;
    await send("Animation.setPlaybackRate", {playbackRate: 0.1});
    await evaluate(`document.querySelector('.desktop-nav a[href="/proof"]').click()`);
    await sleep(1200);
    await shot("route-mid-0.1x");
    report.vtActive = await evaluate(`!!document.documentElement.matches(':active-view-transition')`);
    await sleep(3500);
    await send("Animation.setPlaybackRate", {playbackRate: 1});
    await sleep(600);
    await shot("route-end");
    report.routeUrl = await evaluate("location.pathname");
    report.hdrSame = JSON.stringify(hdrBefore) === JSON.stringify(await rectOf(".header"));
    report.routeAnims = anims.filter(a => /view-transition|m-fade|m-route/.test(a.name + a.props) || a.type === "CSSAnimation").slice(0, 12);
  }

  if (scenario === "home" || scenario === "all") {
    // first load of "/" in a fresh session: logo intro flag + log on home
    await load(BASE + "/", {w: 1440, h: 900});
    report.homeIntro = await evaluate("document.documentElement.getAttribute('data-m-intro')+' / '+document.documentElement.className+' / session='+sessionStorage.getItem('licensr:logo-intro')");
    await load(BASE + "/", {w: 1440, h: 900});
    report.homeIntroReload = await evaluate("String(document.documentElement.getAttribute('data-m-intro'))");
    await shot("home-hero");
  }

  if (scenario === "theme" || scenario === "all") {
    await load(BASE + "/motion", {w: 1440, h: 900});
    await sleep(500);
    anims.length = 0;
    await evaluate(`document.querySelector('.theme-toggle').click()`);
    await sleep(400);
    report.themeTransitions = anims.filter(a => a.type === "CSSTransition").map(a => a.name);
    report.themeNow = await evaluate("document.documentElement.dataset.theme");
  }

  if (scenario === "reduced" || scenario === "reduced-flag" || scenario === "all") {
    const tag = scenario === "reduced-flag" ? "flag" : "emul";
    await load(BASE + "/motion", {w: 1440, h: 1000, reduced: scenario !== "reduced-flag"});
    report[`reduced-${tag}-mq`] = await evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches");
    const fullH = await evaluate("document.documentElement.scrollHeight");
    await send("Emulation.setDeviceMetricsOverride", {width: 1440, height: fullH, deviceScaleFactor: 1, mobile: false});
    await sleep(300); // well before any animation could finish
    await shot(`reduced-${tag}-motion-full`);
    report[`reduced-${tag}-states`] = await evaluate(`[...document.querySelectorAll('[data-motion~=stamp],[data-motion~=line],[data-motion~=assessment-log] li')].map(e=>{const c=getComputedStyle(e);return c.opacity+'|'+c.clipPath+'|'+c.transform}).filter((v,i,a)=>a.indexOf(v)===i)`);
    report[`reduced-${tag}-intro`] = await evaluate("String(document.documentElement.getAttribute('data-m-intro'))");
    await load(BASE + "/", {w: 1440, h: 900, reduced: scenario !== "reduced-flag"});
    report[`reduced-${tag}-home-intro`] = await evaluate("String(document.documentElement.getAttribute('data-m-intro'))");
  }

  if (scenario === "mobile" || scenario === "all") {
    await load(BASE + "/motion", {w: 390, h: 844});
    await sleep(300);
    report.mobileOverflow = await evaluate("document.documentElement.scrollWidth+'/'+innerWidth");
    await evaluate(`document.querySelector('[data-motion~=assessment-log]').scrollIntoView({block:'center'});void 0`);
    await sleep(3600);
    await shot("mobile-log-end");
  }

  report.animations = [...new Map(anims.map(a => [a.name + a.props, a])).values()];
} finally {
  writeFileSync(`${OUT}/report-${scenario}.json`, JSON.stringify(report, null, 2));
  ws.close();
  proc.kill();
}
console.log(JSON.stringify(report, null, 1).slice(0, 6000));
