// Light, Dark or System (the default). The stored choice lives in localStorage; the resolved theme is
// written to <html data-theme> so the CSS tokens in app/globals.css switch. THEME_SCRIPT runs in the
// document head before first paint, so a dark-mode reader never sees a white flash.

export type ThemeChoice = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "komb_theme_v1";
export const THEME_CANVAS = { light: "#f5f4ef", dark: "#08090b" } as const;

const DARK_QUERY = "(prefers-color-scheme: dark)";

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === "light" || value === "dark" || value === "system";
}

export function readThemeChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeChoice(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(choice: ThemeChoice = readThemeChoice()): void {
  const dark = choice === "dark" || (choice === "system" && window.matchMedia(DARK_QUERY).matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  root.style.colorScheme = dark ? "dark" : "light";
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute("content", dark ? THEME_CANVAS.dark : THEME_CANVAS.light);
  }
}

// The same logic as applyTheme, inlined as a string for the head. It also follows a System change
// while the page is open, and a change made in another tab.
export const THEME_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)},m=window.matchMedia(${JSON.stringify(
  DARK_QUERY
)});function a(){var c=localStorage.getItem(k);if(c!=="light"&&c!=="dark")c="system";var d=c==="dark"||(c==="system"&&m.matches),r=document.documentElement;r.setAttribute("data-theme",d?"dark":"light");r.style.colorScheme=d?"dark":"light";var t=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<t.length;i++)t[i].setAttribute("content",d?${JSON.stringify(
  THEME_CANVAS.dark
)}:${JSON.stringify(THEME_CANVAS.light)});}a();m.addEventListener("change",a);window.addEventListener("storage",function(e){if(e.key===k)a();});document.addEventListener("DOMContentLoaded",a);}catch(e){}})();`;
