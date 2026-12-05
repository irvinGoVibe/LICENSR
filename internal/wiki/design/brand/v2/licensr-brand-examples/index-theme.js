const themeButton = document.getElementById('template-theme');
const languageLink = document.querySelector('.lang-switch a[rel="alternate"]');
const en = document.documentElement.lang === 'en';

function applyTheme(theme) {
  const dark = theme === 'dark';
  document.documentElement.dataset.theme = theme;
  themeButton.setAttribute('aria-pressed', String(dark));
  const alternate = new URL(languageLink.href);
  alternate.searchParams.set('theme', theme);
  languageLink.href = alternate.href;
  // Links back to the books carry the same theme; URL keeps ?theme= before #templates.
  for (const link of document.querySelectorAll('a[data-theme-link]')) {
    const target = new URL(link.href);
    target.searchParams.set('theme', theme);
    link.href = target.href;
  }
}

const url = new URL(location.href);
const chosen = url.searchParams.get('theme');
const systemTheme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
applyTheme(chosen === 'light' || chosen === 'dark' ? chosen : systemTheme);
themeButton.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  url.searchParams.set('theme', next);
  history.replaceState(null, '', url);
});
