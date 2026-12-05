"use client";

import { useEffect, useState } from "react";

type Theme = "light" | "dark" | "system";

export function ThemeSwitch() {
  const [t, setT] = useState<Theme>("system");
  useEffect(() => {
    try { const v = window.localStorage.getItem("licensr-theme"); if (v === "light" || v === "dark") setT(v); } catch { /* storage blocked */ }
  }, []);
  const pick = (v: Theme) => {
    setT(v);
    if (v === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v;
    try { if (v === "system") window.localStorage.removeItem("licensr-theme"); else window.localStorage.setItem("licensr-theme", v); } catch { /* storage blocked */ }
  };
  return (
    <span className="theme" role="group" aria-label="Тема">
      {(["light", "dark", "system"] as Theme[]).map((v) => <button key={v} type="button" aria-pressed={t === v} onClick={() => pick(v)}>{v === "light" ? "Светлая" : v === "dark" ? "Тёмная" : "Авто"}</button>)}
    </span>
  );
}
