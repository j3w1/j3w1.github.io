/* i3 keymap: $mod is Alt; bare letters work everywhere outside editable fields,
   and Alt+<letter> works even inside terminals and editable controls. */
import { busy, mode, setMode, ui, wm } from "./wm.js";

const DIR = {
  h: "left", j: "down", k: "up", l: "right",
  ArrowLeft: "left", ArrowDown: "down", ArrowUp: "up", ArrowRight: "right",
};

export const BINDINGS = [
  ["1 – 9", "Switch workspace (8–9 dynamic, Alt+0 for 10)", (e) => e.wsDigit && !e.shiftKey && !e.ctrlKey, (e) => wm.requestWorkspace(e.wsDigit)],
  ["Alt + Shift + 1 – 0", "Move window to workspace and follow", (e) => e.moveDigit && e.shiftKey && e.altKey && !e.ctrlKey, (e) => wm.moveToWorkspaceIndex(e.moveDigit, { follow: true })],
  ["Ctrl + Alt + 1 – 0", "Move window to workspace, stay here", (e) => e.moveDigit && e.ctrlKey && e.altKey, (e) => wm.moveToWorkspaceIndex(e.moveDigit)],
  ["Alt + Tab", "Window switcher (rofi -show window)", (e) => e.key === "Tab" && e.altKey && !e.ctrlKey, () => wm.openSwitcher()],
  ["Ctrl + ← / →", "Previous or next workspace", (e) => e.ctrlKey && /^Arrow(Left|Right)$/.test(e.key), (e) => wm.stepWorkspace(e.key === "ArrowRight" ? 1 : -1)],
  ["`", "Workspace back and forth", (e) => e.k === "`" && !e.ctrlKey, () => wm.workspaceBackAndForth()],
  ["~", "Move window to the previous workspace", (e) => e.k === "~", () => wm.moveToWorkspaceBackAndForth()],
  ["h j k l", "Focus left, down, up, right; arrows too", (e) => !e.shiftKey && !e.ctrlKey && DIR[e.k] && (e.k.length === 1 || e.target.closest?.("[data-wm-window]")), (e) => wm.focus(DIR[e.k])],
  ["Shift + h j k l", "Move the focused window", (e) => e.shiftKey && e.k.length === 1 && DIR[e.k.toLowerCase()], (e) => wm.move(DIR[e.k.toLowerCase()])],
  ["a", "Focus the parent container", "a", () => wm.focusParent()],
  ["b", "Split horizontally", "b", () => wm.split("h")],
  ["v", "Split vertically", "v", () => wm.split("v")],
  ["w", "Tabbed layout", "w", () => wm.setLayout("tabbed")],
  ["s", "Stacked layout", "s", () => wm.setLayout("stacked")],
  ["e", "Toggle split layout", "e", () => wm.toggleSplit()],
  ["f", "Fullscreen", "f", () => wm.toggleFullscreen()],
  ["q", "Close the focused window", (e) => e.k === "q" || e.k === "Q", () => wm.kill()],
  ["u / y / n", "Border none, pixel, normal", (e) => "uyn".includes(e.k) && e.k.length === 1, (e) => wm.setBorder({ u: "none", y: "pixel", n: "normal" }[e.k])],
  ["Shift + S", "Show a floating window on every workspace", "S", () => wm.setSticky("toggle")],
  ["m", "Hide or show the bar", "m", () => wm.setBarMode("toggle")],
  ["Ctrl + Space", "Close every notification", (e) => e.code === "Space" && e.ctrlKey, () => wm.closeNotifications()],
  ["Ctrl + `", "Pop last notification from history", (e) => e.code === "Backquote" && e.ctrlKey, () => wm.historyPop()],
  ["Shift + R", "Restart in place, every window back", "R", () => wm.restart()],
  ["Shift + C", "Reload ~/.config/i3/config live", "C", () => wm.reload()],
  ["Shift + E", "Session menu", "E", () => { ui.power = !ui.power; }],
  ["0", "system mode: (l)ock, (e)xit, switch_(u)ser, (s)uspend, (h)ibernate, (r)eboot, (Shift+s)hutdown", (e) => e.code === "Digit0" && !e.shiftKey && !e.ctrlKey && !e.altKey, () => setMode("system")],
  ["r", "resize mode: h j k l or arrows, Shift for more", "r", () => setMode("resize")],
  ["Shift + G", "gaps mode: inner / outer gaps", "G", () => setMode("gaps")],
  ["Alt + Space", "Switch between tiled and floating", (e) => e.code === "Space" && e.altKey && !e.shiftKey, () => wm.toggleFocusMode()],
  ["Alt + Shift + Space", "Float or tile the window", (e) => e.code === "Space" && e.altKey && e.shiftKey, () => wm.toggleFloating()],
  ["-", "Show or hide the scratchpad", "-", () => wm.scratchpadShow()],
  ["_", "Move window to the scratchpad", "_", () => wm.scratchpadMove()],
  ["Alt + Enter", "Open a terminal; Enter on an empty workspace", (e) => e.key === "Enter" && (e.altKey || wm.activeIsEmpty()), () => wm.spawn("urxvt")],
  ["d / / / :", "Open dmenu command launcher", (e) => ["d", "/", ":"].includes(e.k), (e) => wm.openLauncher(e.k === "/" ? "/" : ":")],
  ["?", "Show keyboard shortcuts", "?", () => { ui.help = true; }],
  ["Escape", "Leave fullscreen, a mode or an overlay", (e) => e.key === "Escape" && !ui.power, () => wm.exitFullscreen()],
];

export const shortcuts = BINDINGS.map(([keys, label]) => ({
  label,
  keys:
    keys === "1 – 9"
      ? ["1 – 9"]
      : keys
          .replace("1 – 0", "1–0")
          .split(/\s+\+\s+|\s+\/\s+|\s+/)
          .filter(Boolean)
          .map((k) => (k.length === 1 && /[a-z]/.test(k) ? k.toUpperCase() : k)),
  rawKeys: keys,
}));

const gap = (which) => (k) =>
  "+=".includes(k)
    ? wm.gaps([which, "all", "plus", "5"])
    : "-_".includes(k)
      ? wm.gaps([which, "all", "minus", "5"])
      : "0)".includes(k)
        ? wm.gaps([which, "all", "set", "0"])
        : false;

const inMode = {
  resize: (k, shift) =>
    k === "r"
      ? setMode("default")
      : DIR[k] || DIR[k.toLowerCase()]
        ? (wm.resize(DIR[k] ?? DIR[k.toLowerCase()], shift ? 10 : 5), true)
        : false,
  system: (k) => {
    const a = { l: "lock", e: "exit", u: "switch_user", s: "suspend", h: "hibernate", r: "reboot", S: "shutdown" }[k];
    return a ? (setMode("default"), wm.power(a)) : false;
  },
  gaps: (k) => (k === "o" ? setMode("gaps outer") : k === "i" ? setMode("gaps inner") : false),
  "gaps inner": gap("inner"),
  "gaps outer": gap("outer"),
};

export const modeKey = (k, shift = false) => {
  if (k === "Escape" || k === "Enter") {
    setMode("default");
    if (k === "Escape") wm.exitFullscreen();
    return true;
  }
  return inMode[mode.value]?.(k, shift) ?? false;
};

const activateFocusedPane = (target) => {
  const win = target?.closest?.("[data-wm-window]");
  if (!win) return false;
  const id = win.dataset.wmWindow;
  if (id === "projects-table") {
    wm.focusWindow("projects-detail");
    return true;
  }
  return false;
};

addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.metaKey || busy()) return;
  const typing = e.target?.closest?.("input, textarea, select, [contenteditable]");
  const alt = e.altKey && !e.ctrlKey;
  if (typing && !alt) return;
  if (e.ctrlKey && !/^Arrow(Left|Right)$/.test(e.key) && e.code !== "Space" && e.code !== "Backquote" && !e.altKey) return;

  const letter = alt && /^Key([A-Z])$/.exec(e.code)?.[1];
  e.k = letter ? (e.shiftKey ? letter : letter.toLowerCase()) : e.key;
  const rawDigit = /^Digit([0-9])$/.exec(e.code)?.[1];
  e.wsDigit = rawDigit ? (rawDigit === "0" ? (e.altKey ? 10 : 0) : Number(rawDigit)) : 0;
  e.moveDigit = rawDigit ? (rawDigit === "0" ? 10 : Number(rawDigit)) : 0;

  if (e.key === "Escape" && ui.power) {
    ui.power = false;
    e.preventDefault();
    return;
  }
  if (mode.value !== "default") {
    if (modeKey(e.k, e.shiftKey)) e.preventDefault();
    return;
  }
  if (e.k === "Enter" && !e.altKey) {
    if (e.target?.closest?.("a, button")) return;
    if (!wm.activeIsEmpty() && activateFocusedPane(e.target)) {
      e.preventDefault();
      return;
    }
  }
  const hit = BINDINGS.find(([, , test]) => (typeof test === "string" ? e.k === test && !e.ctrlKey : test(e)));
  if (hit) {
    e.preventDefault();
    hit[3](e);
  }
});
