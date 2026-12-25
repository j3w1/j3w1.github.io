/* Unified /home/j3w1 virtual filesystem, live editable dotfiles, i3 config
   parser, and live Arch systemd journal ring buffer. */
import { reactive, ref, watch } from "vue";
import {
  bookEntries,
  contentTick,
  dotfile,
  HOME,
  photoEntries,
  projects,
  site,
  writingEntries,
} from "./content.js";

export const vfsTick = ref(0);

const plain = (md) => md.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
const dir = (children, meta = {}) => ({ dir: children, ...meta });
const text = (...lines) => ({ text: lines });

export const aboutLines = [
  `# ${site.identity.name} / ${site.identity.alternateName}`,
  site.identity.role,
  ...site.about.paragraphs,
];

const LIVE_I3_HEADER = `# ~/.config/i3/config — live editable (press i to edit, Esc then :w to save, Shift+C to reload)
gaps inner 14
gaps outer -2
default_border normal
bar position top
bar labels zh
focus_follows_mouse no
title_controls on
picom_dim off
wallpaper black

`;

const ZSHRC_DEFAULT = `# ~/.zshrc — j3w1zsh on Arch Linux
export EDITOR=vim
export TERMINAL=urxvt
export LANG=en_US.UTF-8
export PAGER="less -R"
setopt AUTO_CD HIST_IGNORE_DUPS SHARE_HISTORY
PROMPT='%F{red}%n@%m%f %~ $ '
alias ll='ls -l'
alias la='ls -la'
alias fetch='fastfetch'
alias cfg='vim ~/.config/i3/config'
`;

const BASE_I3_CONFIG = (dotfile("i3-config") ?? "")
  .trimEnd()
  .replace(/^(gaps\s+(?:inner|outer)\s+-?\d+)$/gm, "# $1 (configured at top)");

export const liveFiles = reactive({
  ".config/i3/config": LIVE_I3_HEADER + BASE_I3_CONFIG,
  ".zshrc": ZSHRC_DEFAULT.trimEnd(),
});

const astToText = (blocks = []) =>
  blocks
    .map((block) => {
      if (block.value) return block.value;
      if (Array.isArray(block.children)) {
        return block.children
          .map((child) => child.value ?? (Array.isArray(child.children) ? astToText([child]) : ""))
          .join("");
      }
      return "";
    })
    .filter(Boolean);

export const FS = dir({
  README: text(...site.home.readme),
  "about/": dir(
    {
      "about.md": text(...aboutLines.map(plain)),
      "interests.md": text(
        "## working interests",
        ...site.about.interests.map((i) => `· ${i.label}  ${i.text}`),
      ),
    },
    { ws: "about", desc: "Vim buffer", state: "readable" },
  ),
  "writing/": dir({}, { ws: "writing", desc: "Vim buffer", state: "0 entries" }),
  "books/": dir({}, { ws: "books", desc: "Library", state: "0 entries" }),
  "photography/": dir({}, { ws: "photography", desc: "Directory", state: "0 entries" }),
  "projects/": dir(
    Object.fromEntries(
      projects.map((p) => [
        `${p.id}.md`,
        {
          ...text(
            `# ${p.name}`,
            "",
            p.summary,
            "",
            `stack:      ${p.stack}`,
            `state:      ${p.state}`,
            `repository: ${p.link ?? "Private / internal"}`,
          ),
          note: p.state.toLowerCase(),
          projectId: p.id,
        },
      ]),
    ),
    { ws: "projects", desc: "Application", state: `${projects.length} entries` },
  ),
  "elsewhere/": dir(
    {
      ...Object.fromEntries(
        site.elsewhere.links.map((l) => [l.name, { href: l.href, note: l.href }]),
      ),
      note: text(site.elsewhere.note),
    },
    { ws: "elsewhere", desc: "Links", state: `${site.elsewhere.links.length} entries` },
  ),
  ".zshrc": { live: ".zshrc", editable: true, note: "zsh config" },
  ".Xresources": { dot: "Xresources", note: "X11 resources" },
  ".dmenurc": { dot: "dmenurc", note: "dmenu config" },
  ".config/": dir(
    {
      "i3/": dir({
        config: { live: ".config/i3/config", editable: true, note: "i3 config (live)" },
        "i3status.conf": { dot: "i3status.conf", note: "i3status config" },
      }),
      "dunst/": dir({ dunstrc: { dot: "dunstrc", note: "dunst config" } }),
    },
    { note: "dotfiles" },
  ),
  ".screenlayout/": dir({ "j3w1-obsidian.sh": { dot: "screenlayout.sh", note: "xrandr layout" } }),
});

/* Sync dynamic content-index entries into the unified VFS while preserving
   any user-created files/folders made in Thunar during this session. */
export const syncContentVfs = () => {
  const preserveUser = (existing) =>
    Object.fromEntries(Object.entries(existing ?? {}).filter(([, v]) => v?.userCreated));

  const wEntries = writingEntries.value;
  FS.dir["writing/"].dir = {
    ...Object.fromEntries(
      wEntries.map((item) => [
        `${item.slug}.md`,
        {
          ...text(`# ${item.title}`, "", item.summary ?? "", "", ...astToText(item.blocks)),
          route: `writing/${item.slug}`,
          note: item.date ?? "writing",
          date: item.date,
          title: item.title,
        },
      ]),
    ),
    ...preserveUser(FS.dir["writing/"].dir),
  };
  FS.dir["writing/"].state = `${wEntries.length} ${wEntries.length === 1 ? "entry" : "entries"}`;

  const bEntries = bookEntries.value;
  FS.dir["books/"].dir = {
    ...Object.fromEntries(
      bEntries.map((item) => [
        `${item.slug}.md`,
        {
          ...text(
            `# ${item.title}`,
            `${item.author ?? ""} (${item.year ?? ""}) · ${item.status ?? ""}`,
            "",
            ...astToText(item.notes),
          ),
          route: `books/${item.slug}`,
          note: item.author ?? "book",
          date: item.year ? String(item.year) : undefined,
          title: item.title,
        },
      ]),
    ),
    ...preserveUser(FS.dir["books/"].dir),
  };
  FS.dir["books/"].state = `${bEntries.length} ${bEntries.length === 1 ? "entry" : "entries"}`;

  const pEntries = photoEntries.value;
  FS.dir["photography/"].dir = {
    ...Object.fromEntries(
      pEntries.map((item) => [
        `${item.slug}/`,
        dir(
          Object.fromEntries(
            (item.images ?? []).map((im) => [
              `${im.id}.webp`,
              {
                image: {
                  ...im,
                  w: im.width ?? im.thumbnailWidth ?? 0,
                  h: im.height ?? im.thumbnailHeight ?? 0,
                  entrySlug: item.slug,
                },
                note: im.alt,
                size: im.width && im.height ? `${im.width}x${im.height}` : "",
              },
            ]),
          ),
          {
            route: `photography/${item.slug}`,
            slug: item.slug,
            title: item.title,
            note: `${(item.images ?? []).length} photographs`,
            date: item.date,
          },
        ),
      ]),
    ),
    ...preserveUser(FS.dir["photography/"].dir),
  };
  FS.dir["photography/"].state = `${pEntries.length} ${pEntries.length === 1 ? "entry" : "entries"}`;

  vfsTick.value += 1;
};

watch(contentTick, syncContentVfs, { immediate: true });

export const normPath = (cwd = [], name = "") => {
  const stack = /^(~|\/home\/j3w1)/.test(name) ? [] : [...cwd];
  const cleaned = String(name ?? "")
    .replace(/^(~|\/home\/j3w1)\/?/, "")
    .replace(/^j3w1\/README/, "README");
  for (const part of cleaned.split("/").filter((p) => p && p !== ".")) {
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return stack;
};

export const walkVfs = (cwd = [], name = "") => {
  const stack = normPath(cwd, name);
  let node = FS;
  const resolved = [];
  for (const part of stack) {
    if (node.dir?.[part]) {
      node = node.dir[part];
      resolved.push(part);
    } else if (node.dir?.[`${part}/`]) {
      node = node.dir[`${part}/`];
      resolved.push(`${part}/`);
    } else if (node.dir?.[`${part}.md`]) {
      node = node.dir[`${part}.md`];
      resolved.push(`${part}.md`);
    } else {
      return null;
    }
  }
  return {
    node,
    stack: resolved.map((s) => s.replace(/\/$/, "")),
    key: resolved.map((s) => s.replace(/\/$/, "")).join("/"),
  };
};

export const readVfsText = (node) => {
  if (!node || node.dir) return null;
  if (node.live) return liveFiles[node.live] ?? "";
  if (node.dot) return (dotfile(node.dot) ?? "").trimEnd();
  if (node.href) return `${node.href}`;
  if (node.image) return `${node.image.id}.webp (${node.image.w}x${node.image.h})\n${node.image.alt}`;
  return (node.text ?? []).join("\n");
};

export const writeVfs = (key, content) => {
  const k = key.replace(/^~\/|^\/home\/j3w1\//, "");
  liveFiles[k] = content;
  return true;
};

export const findVfs = (startCwd = [], needle = "") => {
  const start = walkVfs(startCwd, ".");
  if (!start?.node.dir) return [];
  const results = [];
  const q = needle.toLowerCase();
  const visit = (d, prefix) => {
    for (const [k, v] of Object.entries(d)) {
      const p = prefix ? `${prefix}/${k.replace(/\/$/, "")}` : k.replace(/\/$/, "");
      if (!q || p.toLowerCase().includes(q)) results.push(v.dir ? `${p}/` : p);
      if (v.dir) visit(v.dir, p);
    }
  };
  visit(start.node.dir, start.stack.length ? `./${start.stack.join("/")}` : ".");
  return results;
};

export const applyI3Config = (content, wm) => {
  const applied = [];
  const bool = (v) => /^(on|yes|true|1)$/i.test(v);
  for (const raw of String(content ?? "").split("\n")) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    let m;
    if ((m = /^gaps\s+(inner|outer)\s+(-?\d+)$/i.exec(line))) {
      wm.gaps([m[1].toLowerCase(), "all", "set", m[2]], { silent: true });
      applied.push(`gaps ${m[1].toLowerCase()} ${m[2]}`);
    } else if ((m = /^default_border\s+(normal|pixel|none)$/i.exec(line))) {
      wm.setDefaultBorder(m[1].toLowerCase());
      applied.push(`border ${m[1].toLowerCase()}`);
    } else if ((m = /^bar\s+position\s+(top|bottom)$/i.exec(line))) {
      wm.setBarPosition(m[1].toLowerCase(), { silent: true });
      applied.push(`bar ${m[1].toLowerCase()}`);
    } else if ((m = /^bar\s+labels\s+(zh|en)$/i.exec(line))) {
      wm.setBarLabels(m[1].toLowerCase(), { silent: true });
      applied.push(`labels ${m[1].toLowerCase()}`);
    } else if ((m = /^focus_follows_mouse\s+(yes|no|on|off|true|false)$/i.exec(line))) {
      wm.setFocusFollowsMouse(bool(m[1]) ? "on" : "off", { silent: true });
      applied.push(`ffm ${bool(m[1]) ? "on" : "off"}`);
    } else if ((m = /^title_controls\s+(yes|no|on|off|true|false)$/i.exec(line))) {
      wm.setTitleControls(bool(m[1]) ? "on" : "off", { silent: true });
      applied.push(`controls ${bool(m[1]) ? "on" : "off"}`);
    } else if ((m = /^picom_dim\s+(yes|no|on|off|true|false)$/i.exec(line))) {
      wm.setPicomDim(bool(m[1]) ? "on" : "off", { silent: true });
      applied.push(`picom ${bool(m[1]) ? "on" : "off"}`);
    } else if ((m = /^wallpaper\s+(black|ember|ridge)$/i.exec(line))) {
      wm.setWallpaper(m[1].toLowerCase(), { silent: true });
      applied.push(`paper ${m[1].toLowerCase()}`);
    }
  }
  return applied;
};

export const journal = reactive([]);
const pad = (n) => String(n).padStart(2, "0");
export const logEvent = (unit, message) => {
  const d = new Date();
  const stamp = `${d.toLocaleDateString("en", { month: "short" })} ${String(d.getDate()).padStart(2, " ")} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  journal.push({ stamp, unit, message });
  if (journal.length > 180) journal.splice(0, journal.length - 180);
};
logEvent("systemd[1]", "Started Arch Linux i3 desktop session (j3w1).");
logEvent("lightdm[812]", "Seat seat0 ready on tty1.");
logEvent("i3[904]", `Loaded ${HOME}/.config/i3/config`);
