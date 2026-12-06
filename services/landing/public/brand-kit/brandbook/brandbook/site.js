const search = document.querySelector('#chapter-search');
const reset = document.querySelector('#clear-search');
const status = document.querySelector('#search-count');
const chapters = [...document.querySelectorAll('.brand-chapter')];
const links = [...document.querySelectorAll('#brand-nav a[href^="#"]')];
const english = document.documentElement.lang === 'en';
const mast = document.querySelector('.mast');
let readingHash = '';
let scrollFrame = 0;

function normalize(value) {
  return value.toLocaleLowerCase(english ? 'en' : 'ru').replaceAll('ё', 'е');
}

function applySearch() {
  const terms = normalize(search.value.trim()).split(/\s+/).filter(Boolean);
  let visible = 0;
  for (const chapter of chapters) {
    chapter.hidden = !terms.every(term => normalize(chapter.textContent).includes(term));
    if (!chapter.hidden) visible++;
  }
  reset.hidden = !terms.length;
  const message = english ? 'Sections found: ' : 'Разделов найдено: ';
  status.textContent = terms.length ? (visible ? message + visible : english ? 'No matching sections.' : 'Ничего не найдено.') : '';
  queueReadingChapter();
}

function setChapter(hash) {
  if (readingHash === hash) return;
  readingHash = hash;
  for (const item of links) {
    if (item.hash === hash) item.setAttribute('aria-current', 'location');
    else item.removeAttribute('aria-current');
  }
}

function queueReadingChapter() {
  if (scrollFrame) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    const guide = mast.getBoundingClientRect().bottom + 38;
    const visible = chapters.filter(chapter => !chapter.hidden);
    const atEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    const current = atEnd ? visible.at(-1) : visible.findLast(chapter => chapter.getBoundingClientRect().top <= guide);
    setChapter(current ? '#' + current.id : '');
  });
}

window.addEventListener('scroll', queueReadingChapter, {passive: true});
window.addEventListener('resize', queueReadingChapter);

search.addEventListener('input', applySearch);
reset.addEventListener('click', () => {
  search.value = '';
  applySearch();
  search.focus();
});
for (const link of document.querySelectorAll('a[href^="#"]')) link.addEventListener('click', () => {
  search.value = '';
  applySearch();
  setChapter(link.hash);
});
window.addEventListener('hashchange', () => setChapter(location.hash));
setChapter(location.hash);


const sidebar = document.querySelector('.sidebar');
const menu = document.querySelector('#brand-nav');
const toggle = document.querySelector('#nav-toggle');
sidebar.dataset.navReady = 'true';
menu.dataset.collapsed = 'true';
toggle.addEventListener('click', () => {
  const collapsed = menu.dataset.collapsed !== 'true';
  menu.dataset.collapsed = String(collapsed);
  toggle.setAttribute('aria-expanded', String(!collapsed));
});

const themeButton = document.querySelector('#theme-toggle');
const themeInUrl = new URL(location.href).searchParams.get('theme');
function isTheme(value) {
  return value === 'light' || value === 'dark';
}
function saveTheme(theme) {
  try { localStorage.setItem('licensr-brandbook-theme', theme); } catch {}
}
function readTheme() {
  try { return localStorage.getItem('licensr-brandbook-theme'); } catch { return null; }
}
function setTheme(value) {
  const dark = value === 'dark';
  document.documentElement.dataset.theme = value;
  themeButton.setAttribute('aria-pressed', String(dark));
  themeButton.setAttribute('aria-label', english ? (dark ? 'Theme: switch to light' : 'Theme: switch to dark') : (dark ? 'Тема: включить светлую' : 'Тема: включить тёмную'));
  for (const link of document.querySelectorAll('a[href^="logobook/index.html"]')) {
    const target = new URL(link.href);
    target.searchParams.set('lang', document.documentElement.lang);
    target.searchParams.set('theme', value);
    link.setAttribute('href', 'logobook/index.html' + target.search + target.hash);
  }
  // Brandbook and templates catalog keep the theme, also when the link opens in a new tab.
  for (const link of document.querySelectorAll('.doc-switch a[data-theme-link], a[href^="licensr-brand-examples/index"]')) {
    const raw = link.getAttribute('href');
    const target = new URL(link.href);
    target.searchParams.set('theme', value);
    link.setAttribute('href', raw.split(/[?#]/)[0] + target.search + target.hash);
  }
}
const rememberedTheme = readTheme();
setTheme(isTheme(themeInUrl) ? themeInUrl : isTheme(rememberedTheme) ? rememberedTheme : (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
themeButton.hidden = false;
themeButton.addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(theme);
  saveTheme(theme);
  const url = new URL(location.href);
  url.searchParams.set('theme', theme);
  history.replaceState(null, '', url);
});
document.querySelector('.lang-switch a[rel="alternate"]')?.addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
  const destination = new URL(event.currentTarget.href);
  destination.searchParams.set('theme', document.documentElement.dataset.theme);
  destination.hash = location.hash;
  event.preventDefault();
  location.assign(destination);
});

const tableObserver = new ResizeObserver(entries => {
  for (const {target} of entries) {
    const hint = target.previousElementSibling;
    hint.hidden = target.scrollWidth <= target.clientWidth;
  }
});
for (const wrapper of document.querySelectorAll('.table-wrap')) {
  const hint = document.createElement('p');
  hint.className = 'table-scroll-hint';
  hint.textContent = english ? 'Scroll sideways to read all columns.' : 'Прокрутите таблицу вбок, чтобы увидеть все столбцы.';
  hint.hidden = true;
  wrapper.before(hint);
  tableObserver.observe(wrapper);
}

const templateDialog = document.querySelector('#template-dialog');
if (templateDialog && typeof templateDialog.showModal === 'function') {
  const previewTitle = templateDialog.querySelector('#template-dialog-title');
  const previewImage = templateDialog.querySelector('#template-dialog-image');
  let previewTrigger;
  for (const link of document.querySelectorAll('.template-image[data-preview-title]')) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
      event.preventDefault();
      previewTrigger = link;
      previewTitle.textContent = link.dataset.previewTitle;
      previewImage.alt = link.querySelector('img').alt;
      previewImage.src = link.href;
      templateDialog.showModal();
    });
  }
  templateDialog.addEventListener('close', () => previewTrigger?.focus());
}

// Print and PDF: open folded tables so nothing is cut, restore after printing.
const foldedForPrint = [];
addEventListener('beforeprint', () => {
  document.querySelectorAll('details:not([open])').forEach((d) => { d.open = true; foldedForPrint.push(d); });
});
addEventListener('afterprint', () => { foldedForPrint.splice(0).forEach((d) => { d.open = false; }); });

// Press block: copy the 50-word description.
document.querySelectorAll('.copy-btn[data-copy]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const text = document.getElementById(btn.dataset.copy)?.textContent.trim() ?? '';
    const live = document.getElementById('copy-status');
    try {
      await navigator.clipboard.writeText(text);
      if (live) live.textContent = btn.dataset.done;
      const label = btn.textContent; btn.textContent = btn.dataset.done;
      setTimeout(() => { btn.textContent = label; }, 1600);
    } catch { if (live) live.textContent = ''; }
  });
});

// Chapter 10: logo intro videos. Theme picks light or dark files; silent version may start in view.
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
document.querySelectorAll('.motion-clip').forEach((clip) => {
  const video = clip.querySelector('video');
  let variant = 'silent';
  const theme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const fileFor = (v) => `${clip.dataset.clip}-${theme()}-1080p${v === 'sound' ? '-sound' : ''}.mp4`;
  const apply = (play) => {
    const src = fileFor(variant);
    if (video.getAttribute('src') !== src) {
      video.src = src;
      video.poster = `${clip.dataset.poster}-${theme()}-poster.jpg`;
    }
    const sound = variant === 'sound';
    video.muted = !sound;
    video.loop = !sound;
    clip.querySelectorAll('[data-variant]').forEach((el) => {
      if (el.tagName === 'BUTTON') el.setAttribute('aria-pressed', String(el.dataset.variant === variant));
      else el.href = fileFor(el.dataset.variant);
    });
    if (play) video.play().catch(() => {});
  };
  clip.querySelectorAll('button[data-variant]').forEach((button) => {
    button.addEventListener('click', () => {
      variant = button.dataset.variant;
      apply(variant === 'sound');
    });
  });
  new MutationObserver(() => apply(false)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) { if (variant === 'silent') video.pause(); return; }
      if (variant === 'silent' && !reduceMotion.matches) video.play().catch(() => {});
    }), { threshold: 0.5 }).observe(video);
  }
  apply(false);
});

// Archive sizes: one table for HTML, print and file:// (bytes from the files in logobook/, `stat -f%z`).
// Decimal megabytes (÷ 1 000 000), one decimal; comma in RU, point in EN. The logobook uses the same table.
const ZIP_BYTES = {
  'licensr-logo-pack-v1.0-2026-12-05.zip': 11384027,
  'licensr-mark-intro-masters-v1.0-2026-12-05.zip': 34461879,
  'licensr-logo-intro-masters-v1.0-2026-12-05.zip': 64521021,
};
const zipLabel = (bytes, lang) => {
  const value = (bytes / 1e6).toFixed(1);
  return lang === 'ru' ? `${value.replace('.', ',')} МБ` : `${value} MB`;
};
document.querySelectorAll('[data-zip-size]').forEach((label) => {
  const link = label.closest('a') || label.closest('li, .dl-pack')?.querySelector('a[download]');
  const bytes = link && ZIP_BYTES[link.getAttribute('href').split('/').pop()];
  if (bytes) label.textContent = zipLabel(bytes, document.documentElement.lang);
});

// Anchor jumps and keyboard focus stop below the sticky masthead: its real height plus 8 px (scroll-padding in components.css).
(() => {
  const mast = document.querySelector('.mast');
  if (!mast) return;
  const sync = () => {
    const sticky = getComputedStyle(mast).position === 'sticky' || getComputedStyle(mast).position === 'fixed';
    document.documentElement.style.setProperty('--mast-h', (sticky ? Math.ceil(mast.getBoundingClientRect().height) : 0) + 'px');
  };
  sync();
  if ('ResizeObserver' in window) new ResizeObserver(sync).observe(mast);
  addEventListener('resize', sync);
})();
