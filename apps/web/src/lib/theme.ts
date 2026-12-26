export const THEME_KEY = "rrw_theme";

/** Runs in <head> before first paint so a dark-mode visitor never sees a light flash. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");document.documentElement.classList.toggle("dark",t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches)}catch(e){}`;
