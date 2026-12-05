"use client";
import {useEffect,useState} from "react";
export function ThemeToggle(){const [theme,setTheme]=useState("light");useEffect(()=>setTheme(document.documentElement.dataset.theme||"light"),[]);function toggle(){const next=theme==="light"?"dark":"light";document.documentElement.dataset.theme=next;try{localStorage.setItem("theme",next)}catch{}setTheme(next)}return <button className="theme-toggle" onClick={toggle} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}>{theme === "light" ? "Dark" : "Light"}</button>}
