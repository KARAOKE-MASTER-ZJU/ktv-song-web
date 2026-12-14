import type { RoomSettings } from "@/types";

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
const reducedMotionQuery = window.matchMedia(
  "(prefers-reduced-motion: reduce)",
);

// 浏览器顶栏、底栏的颜色取页面底色，随主题切换。
export function syncThemeColor() {
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (meta) meta.content = getComputedStyle(document.body).backgroundColor;
}

function isDark(theme: string | undefined) {
  return theme === "dark" || (theme !== "light" && darkQuery.matches);
}

export function isDarkTheme() {
  return isDark(document.documentElement.dataset.theme);
}

// 首屏由 index.html 内联脚本设置 data-theme，这里处理设置变更。
export function applyTheme(theme: RoomSettings["theme"]) {
  const root = document.documentElement;
  const write = () => {
    if (theme === "system") delete root.dataset.theme;
    else root.dataset.theme = theme;
    syncThemeColor();
  };

  if (isDarkTheme() === isDark(theme)) {
    write();
    return;
  }

  // 明暗真正变化时，先让所有颜色在同一帧到位，再整屏淡入淡出。
  const commit = () => {
    root.classList.add("theme-switching");
    write();
    getComputedStyle(root).color;
    root.classList.remove("theme-switching");
  };

  if (document.startViewTransition && !reducedMotionQuery.matches) {
    document.startViewTransition(commit);
  } else {
    commit();
  }
}

darkQuery.addEventListener("change", syncThemeColor);
