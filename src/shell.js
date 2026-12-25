/* Interactive Arch zsh over unified /home/j3w1 VFS with pipes, pacman,
   journalctl, systemctl status, vim, ranger, and full command parity. */
import { reactive } from "vue";
import { BOOT_BANNER, BOOT_LOG } from "../assets/js/wm/console.js";
import { HOME, HOST, KERNEL, site } from "./content.js";
import { findVfs, FS, journal, readVfsText, walkVfs } from "./vfs.js";
import { phone, prefs, windows, wm, WORKSPACES } from "./wm.js";

const HELP = [
  ["ls", "list this directory (supports pipes: ls | grep ...)"],
  ["cd <dir>", "change directory, e.g. cd projects"],
  ["cat <file>", "read a file, project, or dotfile"],
  ["vim [file]", "edit or read a file in Vim (default: ~/.config/i3/config)"],
  ["ranger", "open 3-column terminal file manager"],
  ["find [name]", "search files under the current directory"],
  ["grep / head / tail / wc", "pipe filters: e.g. pacman -Q | grep i3"],
  ["open <name>", "go to a workspace, an entry or a link"],
  ["pwd, tree, history, env, which", "shell inspection utilities"],
  ["pacman -Q", "installed Arch packages powering this desktop"],
  ["fastfetch, htop, feh, cmatrix, conky", "launch native Arch apps"],
  ["dmenu, rofi, keys, man, wiki", "launchers and documentation"],
  ["i3-msg <cmd>", "run any i3 command (layout, picom, bar, rename, etc.)"],
  ["journalctl [-n N|-b]", "live Arch systemd session journal"],
  ["systemctl status", "live systemd service status"],
  ["dunstctl <cmd>", "close-all, set-paused toggle, history-pop"],
  ["notify-send <text>", "send a dunst notification"],
  ["i3exit <action>", "lock, logout, suspend, hibernate, reboot, shutdown"],
  ["xrandr, screenlayout, uname, uptime, date", "system and display info"],
  ["echo, whoami, sudo, logout, clear, exit", "session commands"],
];

const KEYS = [
  ["1 – 9 / Alt + 0", "switch workspace (8–10 dynamic)"],
  ["Alt + Tab", "rofi window switcher"],
  ["h j k l", "move focus"],
  ["w s e", "tabbed, stacked, split"],
  ["f", "fullscreen"],
  ["q", "close window"],
  ["r", "resize mode"],
  ["Shift + C", "reload live ~/.config/i3/config"],
  ["Shift + R", "restart in place"],
  ["/ or :", "dmenu"],
  ["?", "every key"],
];

const PACKAGES = [
  ["vue", "3.5.48-1"], ["@j3w1/ui", "5.1.0-1"], ["i3-wm", "4.24-1"], ["i3lock", "2.16-1"],
  ["rxvt-unicode", "9.31-4"], ["thunar", "4.20.1-1"], ["vim", "9.1.0912-1"], ["ranger", "1.9.4-1"],
  ["picom", "12.5-1"], ["dunst", "1.12.0-1"], ["dmenu", "5.3-2"], ["rofi", "1.7.8-1"],
  ["fastfetch", "2.34.1-1"], ["htop", "3.3.0-2"], ["conky", "1.21.9-1"], ["feh", "3.10.3-1"],
  ["cmatrix", "2.0-3"], ["zsh", "5.9-5"], ["lightdm", "1:1.32.0-6"], ["systemd", "257.1-1"],
];

export const uptime = () => {
  const s = Math.floor(performance.now() / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  return h ? `${h}h ${m % 60}m` : m ? `${m}m ${s % 60}s` : `${s}s`;
};

const whoamiLines = () => [
  { kind: "identity", parts: [[`${site.identity.name} / ${site.identity.alternateName}`, "bold"]] },
  { parts: [[site.identity.role.toLowerCase()]] },
];

const pairs = (list, tone = "key", kind = "") => {
  const w = Math.max(0, ...list.map(([a]) => a.length)) + 2;
  return list.map(([a, b, href]) => ({
    kind,
    parts: [[a, tone, href], [" ".repeat(Math.max(1, w - a.length))], [b]],
  }));
};

const lineTexts = (items) =>
  items.flatMap((l) => {
    if (typeof l === "string") return [l];
    if (l.kind === "list" && l.rows) return l.rows.map(([n, note]) => `${n}  ${note}`);
    if (l.kind === "dotfile" && typeof l.text === "string") return l.text.split("\n");
    return [(l.parts ?? []).map(([t]) => t).join("")];
  });

const links = site.elsewhere.links;
const lw = Math.max(...links.map((l) => l.name.length));
const elsewhereInit = () => [
  { path: "~/elsewhere", cmd: phone.value ? "ls -l | cut -c12-" : "ls -l" },
  ...(phone.value ? [] : [{ parts: [[`total ${links.length}`, "dim"]] }]),
  ...links.map((l) => ({
    kind: "list",
    parts: [
      ...(phone.value ? [] : [["lrwxrwxrwx ", "dim"]]),
      [l.name, "link", l.href],
      [`${" ".repeat(phone.value ? 0 : lw - l.name.length)} -> `, "dim"],
      [(l.label ?? l.href).replace("https://", "")],
    ],
  })),
  { path: "~/elsewhere", cmd: "cat note" },
  { parts: [[site.elsewhere.note]] },
];

const splitPipes = (raw) => {
  const out = [];
  let cur = "";
  let q = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if ((ch === "'" || ch === '"') && (!q || q === ch)) {
      q = q ? "" : ch;
      cur += ch;
    } else if (ch === "|" && !q) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};

const parseArgs = (seg) => {
  const out = [];
  let cur = "";
  let q = "";
  for (let i = 0; i < seg.length; i += 1) {
    const ch = seg[i];
    if ((ch === "'" || ch === '"') && (!q || q === ch)) {
      q = q ? "" : ch;
    } else if (/\s/.test(ch) && !q) {
      if (cur) {
        out.push(cur);
        cur = "";
      }
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
};

export const createShell = (id) => {
  const sh = reactive({ lines: [], cwd: [], history: [] });
  const path = () => ["~", ...sh.cwd].join("/");
  const here = () => walkVfs(sh.cwd, ".")?.node.dir ?? {};

  const execStage = (seg, stdin) => {
    const buf = [];
    const say = (...lines) => buf.push(...lines.map((l) => (typeof l === "string" ? { parts: [[l]] } : l)));
    const dim = (l) => buf.push({ parts: [[l, "dim"]] });
    const [name, ...args] = seg.startsWith("notify-send")
      ? [seg.split(" ")[0], ...seg.slice(12).trim().split(" ")]
      : parseArgs(seg);
    const stdinLines = stdin ? lineTexts(stdin) : null;

    const bootLines = () => [
      ...BOOT_BANNER.filter(Boolean).map((l) => ({ parts: [[`-- ${l}`, "dim"]] })),
      ...BOOT_LOG.map(([kind, l]) => ({
        parts:
          kind === "ok"
            ? [["[  "], ["OK", "ok"], ["  ] "], [l]]
            : [[kind === "start" ? `         ${l}` : l, kind === "welcome" ? "bold" : "dim"]],
      })),
    ];

    const run = {
      help: () => {
        say(
          { parts: [["Commands you can type here", "bold"]] },
          ...pairs(HELP),
          "",
          { parts: [["Keys you press anywhere on the desktop", "bold"]] },
          ...pairs(KEYS),
        );
        dim("Nothing here can be broken for good: reloading restores the desktop.");
      },
      keys: () => say(...pairs(KEYS)),
      man: () => wm.spawn("man"),
      wiki: () => {
        dim("opening /wiki/");
        window.open("/wiki/", "_blank", "noopener");
      },
      dmenu: () => wm.openLauncher(),
      rofi: () => wm.openSwitcher(),
      logout: () => wm.logout(),
      clear: () => {
        sh.lines = [];
        return { cleared: true };
      },
      pwd: () => say([HOME, ...sh.cwd].join("/")),
      whoami: () => say(...whoamiLines()),
      date: () => say(new Date().toString()),
      history: () => sh.history.forEach((h, i) => say(`${String(i + 1).padStart(4, " ")}  ${h}`)),
      env: () =>
        say(
          `USER=j3w1`,
          `HOME=${HOME}`,
          `PWD=${[HOME, ...sh.cwd].join("/")}`,
          `SHELL=/usr/bin/zsh`,
          `TERM=rxvt-unicode-256color`,
          `WM=i3`,
          `EDITOR=vim`,
          `LANG=en_US.UTF-8`,
          `DISPLAY=:0`,
        ),
      which: (a) => {
        if (!a) return dim("which: missing operand");
        if (Object.hasOwn(run, a)) say(`/usr/bin/${a}`);
        else dim(`${a} not found`);
      },
      ls: (a) => {
        const target = a?.startsWith("-") ? "." : a ?? ".";
        const at = walkVfs(sh.cwd, target);
        if (!at?.node.dir) return dim(`ls: ${target}: no such directory`);
        const entries = Object.entries(at.node.dir).filter(([n]) => (a?.includes("a") ? true : !n.startsWith(".")));
        if (!entries.length) return dim("total 0");
        buf.push({
          kind: "list",
          rows: entries.map(([n, v]) => [
            n,
            v.note ?? v.state ?? (v.dir ? "directory" : v.dot || v.live ? "config" : "file"),
            v.href ?? null,
          ]),
        });
      },
      tree: () => {
        const go = (node, pad) => {
          const e = Object.entries(node);
          e.forEach(([n, v], i) => {
            const last = i === e.length - 1;
            say({ parts: [[`${pad}${last ? "└── " : "├── "}`, "dim"], [n, v.dir ? "hi" : ""]] });
            if (v.dir) go(v.dir, pad + (last ? "    " : "│   "));
          });
        };
        dim(".");
        go(FS.dir, "");
      },
      find: (...a) => {
        const q = a.find((x) => !x.startsWith("-")) ?? "";
        const hits = findVfs(sh.cwd, q);
        hits.length ? say(...hits) : dim("find: no matching files");
      },
      cd: (a) => {
        const at = walkVfs(sh.cwd, a ?? "~");
        if (!at) return dim(`cd: no such directory: ${a}`);
        if (!at.node.dir) return dim(`cd: not a directory: ${a}`);
        sh.cwd = at.stack;
      },
      cat: (a) => {
        if (!a && stdinLines) return say(...stdinLines);
        const at = a && walkVfs(sh.cwd, a);
        if (!a) return dim("cat: missing operand");
        if (!at) return dim(`cat: ${a}: no such file`);
        if (at.node.dir) return dim(`cat: ${a}: is a directory`);
        if (at.node.href) return say({ parts: [[`${a} -> `], [at.node.href, "link", at.node.href]] });
        const content = readVfsText(at.node) ?? "";
        if (at.node.dot || at.node.live) {
          buf.push({ kind: "dotfile", text: content, parts: [[content]] });
        } else {
          say(...content.split("\n"));
        }
      },
      vim: (a = "~/.config/i3/config") => {
        const at = walkVfs(sh.cwd, a);
        if (!at || at.node.dir) return dim(`vim: ${a}: not an editable file`);
        wm.openFile(at.key);
      },
      open: (a) => {
        const target = (a ?? "").replace(/\/$/, "");
        const at = walkVfs(sh.cwd, target);
        if (!target) return dim("open: missing operand");
        if (at?.node.href) {
          dim(`opening ${at.node.href}`);
          return window.open(at.node.href, "_blank", "noopener");
        }
        if (at?.node.route) return wm.openRoute(at.node.route);
        if (WORKSPACES.includes(target)) return wm.openWorkspace(target);
        if (at && !at.node.dir) return wm.openFile(at.key);
        dim(`open: cannot open ${target}`);
      },
      grep: (...a) => {
        const ci = a.includes("-i");
        const pat = a.find((x) => !x.startsWith("-"));
        if (!pat) return dim("usage: grep [-i] PATTERN [FILE]");
        const fileArg = a.filter((x) => !x.startsWith("-"))[1];
        let src = stdinLines;
        if (!src && fileArg) {
          const at = walkVfs(sh.cwd, fileArg);
          src = at && !at.node.dir ? (readVfsText(at.node) ?? "").split("\n") : null;
        }
        if (!src) return dim("grep: no input");
        const rx = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), ci ? "i" : "");
        src.filter((l) => rx.test(l)).forEach((l) => say(l));
      },
      head: (...a) => {
        const idx = a.indexOf("-n");
        const n = idx >= 0 ? Number(a[idx + 1]) || 10 : Number(a[0]?.replace("-", "")) || 10;
        const fileArg = a.find((x, i) => !x.startsWith("-") && i !== idx + 1);
        const src = stdinLines ?? (fileArg ? (readVfsText(walkVfs(sh.cwd, fileArg)?.node) ?? "").split("\n") : null);
        if (!src) return dim("head: no input");
        say(...src.slice(0, n));
      },
      tail: (...a) => {
        const idx = a.indexOf("-n");
        const n = idx >= 0 ? Number(a[idx + 1]) || 10 : Number(a[0]?.replace("-", "")) || 10;
        const fileArg = a.find((x, i) => !x.startsWith("-") && i !== idx + 1);
        const src = stdinLines ?? (fileArg ? (readVfsText(walkVfs(sh.cwd, fileArg)?.node) ?? "").split("\n") : null);
        if (!src) return dim("tail: no input");
        say(...src.slice(-n));
      },
      wc: (...a) => {
        const flag = a.find((x) => x.startsWith("-"));
        const fileArg = a.find((x) => !x.startsWith("-"));
        const src = stdinLines ?? (fileArg ? (readVfsText(walkVfs(sh.cwd, fileArg)?.node) ?? "").split("\n") : null);
        if (!src) return dim("wc: no input");
        const lines = src.length;
        const words = src.join(" ").trim().split(/\s+/).filter(Boolean).length;
        const chars = src.join("\n").length;
        if (flag === "-l") say(String(lines));
        else if (flag === "-w") say(String(words));
        else if (flag === "-c") say(String(chars));
        else say(`${lines}  ${words}  ${chars}`);
      },
      sort: () => { if (stdinLines) say(...[...stdinLines].sort()); },
      uniq: () => { if (stdinLines) say(...stdinLines.filter((l, i) => l !== stdinLines[i - 1])); },
      pacman: (...a) => {
        if (!a.length || a[0].startsWith("-Q")) say(...pairs(PACKAGES, "hi"));
        else dim("error: you cannot perform this operation unless you are root (try pacman -Q).");
      },
      sudo: () =>
        dim("j3w1 is already root of this workstation. Run it without sudo — nothing here can be broken for good."),
      "i3-msg": (...a) => dim(`i3-msg: ${wm.runCommand(a.join(" ")) || "ok"}`),
      picom: (...a) => dim(`picom: ${wm.runCommand(["picom", ...a].join(" ")) || "ok"}`),
      i3exit: (a = "logout") => { if (!wm.power(a)) dim(`i3exit: unknown action ${a}`); },
      reboot: () => wm.power("reboot"),
      poweroff: () => wm.power("shutdown"),
      shutdown: () => wm.power("shutdown"),
      systemctl: (...a) => {
        if (a[0] === "status") {
          say(
            { parts: [["● ", "ok"], ["archlinux", "bold"]] },
            "    State: running",
            `     Jobs: 0 queued · ${wm.processList().length} windows`,
            `   Uptime: ${uptime()}`,
            `    Units: i3.service (active), dunst.service (${prefs.dnd ? "paused" : "active"}), picom.service (${prefs.picomDim ? "dim" : "active"}), lightdm.service (active)`,
            "",
            ...journal.slice(-6).map((j) => ({ parts: [[`${j.stamp} `, "dim"], [`archlinux ${j.unit}: `, "key"], [j.message]] })),
          );
          return;
        }
        const r = wm.runCommand(["systemctl", ...a].join(" "));
        if (r) dim(r);
      },
      journalctl: (...a) => {
        if (a.includes("-b")) say(...bootLines());
        const nIdx = a.indexOf("-n");
        const count = nIdx >= 0 ? Math.max(1, Number(a[nIdx + 1]) || 10) : a.includes("-f") ? 12 : 20;
        const rows = journal.slice(-count);
        if (a.includes("-b")) say("");
        say(...rows.map((j) => ({ parts: [[`${j.stamp} `, "dim"], [`archlinux ${j.unit}: `, "key"], [j.message]] })));
        if (a.includes("-f")) dim("-- following live session journal (Ctrl+C to return) --");
      },
      dunstctl: (...a) => {
        if (a[0] === "is-paused") return say(String(prefs.dnd));
        const r = wm.runCommand(["dunstctl", ...a].join(" "));
        if (r) dim(r);
      },
      "notify-send": (...a) => {
        const joined = a.join(" ").trim();
        if (!joined) return dim("notify-send: no summary specified");
        const [s, ...b] = joined.split(/\s{2,}|\\n/);
        wm.notify(s, b.join(" "));
      },
      xrandr: () =>
        say(
          `Screen 0: current ${screen.width} x ${screen.height}`,
          `browser connected primary ${innerWidth}x${innerHeight}+0+0 (${devicePixelRatio}x)`,
          { parts: [["the old three-monitor layout: type screenlayout", "dim"]] },
        ),
      screenlayout: () => run.cat("~/.screenlayout/j3w1-obsidian.sh"),
      uname: (a) => say(a === "-a" ? `Linux archlinux ${KERNEL} #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux` : "Linux"),
      hostname: () => say("archlinux"),
      uptime: () => say(` ${new Date().toTimeString().slice(0, 8)} up ${uptime()},  1 user (session uptime)`),
      echo: (...a) => say(a.join(" ")),
      exit: () => wm.killWindow(id),
    };
    ["fastfetch", "neofetch", "htop", "cmatrix", "feh", "conky", "ranger"].forEach((app) => {
      run[app] = () => wm.spawn(app === "fastfetch" ? "neofetch" : app);
    });
    run["?"] = run.help;

    if (!name) return { buf };
    if (Object.hasOwn(run, name)) {
      const res = run[name](...args);
      if (res?.cleared) return { buf: [], cleared: true };
    } else {
      say(`zsh: command not found: ${name}`);
      dim(
        /^[/:]/.test(name)
          ? "That is a desktop shortcut, not a command: press it outside the terminal, or type dmenu."
          : "Type help for the commands you can use here.",
      );
    }
    return { buf };
  };

  const flattenStage = (buf) =>
    buf.flatMap((item) => {
      if (item.kind === "list" && item.rows) {
        return item.rows.map(([n, note]) => ({ parts: [[`${n}  ${note}`]] }));
      }
      if (item.kind === "dotfile" && item.text) {
        return item.text.split("\n").map((l) => ({ parts: [[l]] }));
      }
      return [item];
    });

  Object.assign(sh, {
    path,
    exec(raw) {
      const line = raw.trim();
      sh.lines.push({ path: path(), cmd: raw });
      if (!line) return;
      sh.history.push(line);
      const stages = splitPipes(line);
      let carry = null;
      for (let i = 0; i < stages.length; i += 1) {
        const res = execStage(stages[i], carry);
        if (res.cleared) {
          carry = null;
          break;
        }
        carry = i < stages.length - 1 ? flattenStage(res.buf) : res.buf;
      }
      if (carry?.length) sh.lines.push(...carry);
      if (windows[id]) windows[id].title = `${HOST}: ${path()}`;
    },
    complete(value) {
      const parts = value.split(/\s+/);
      const last = parts.at(-1);
      const commands = [
        "ls", "cd", "cat", "vim", "ranger", "find", "grep", "head", "tail", "wc", "sort", "uniq",
        "open", "pwd", "tree", "history", "env", "which", "pacman", "fastfetch", "neofetch", "htop",
        "feh", "cmatrix", "conky", "dmenu", "rofi", "keys", "man", "wiki", "i3-msg", "picom", "i3exit",
        "journalctl", "systemctl", "dunstctl", "notify-send", "xrandr", "screenlayout", "uname",
        "hostname", "uptime", "date", "echo", "whoami", "sudo", "logout", "clear", "exit", "help",
      ];
      const pool = parts.length < 2 ? commands : Object.keys(here());
      const hits = pool.filter((n) => n.startsWith(last));
      if (hits.length === 1) return [...parts.slice(0, -1), hits[0]].join(" ");
      if (hits.length) sh.lines.push({ parts: [[hits.join("  "), "dim"]] });
      return value;
    },
    cancel: (value) => sh.lines.push({ path: path(), cmd: `${value}^C` }),
  });

  if (id === "home-terminal") {
    sh.lines.push(
      { path: "~", cmd: "whoami" },
      ...whoamiLines(),
      { path: "~", cmd: "cat README" },
      ...site.home.readme.map((l) => ({ parts: [[l]] })),
      { path: "~", cmd: "printf '%s\\n' focus/*" },
      { kind: "list", rows: site.home.focus.map((f) => [`focus/${f.name}`, f.text, null]) },
    );
  } else if (id === "elsewhere-links") {
    sh.cwd = ["elsewhere"];
    sh.lines.push(...elsewhereInit());
  }
  return sh;
};
