/* Unit tests for session resilience, capability detection, stored preference
   defaults/validation, and i3-msg command handlers. */

import assert from "node:assert/strict";
import test from "node:test";

import { runCommand } from "../assets/js/wm/commands.js";
import { KEYS, LOCK_THRESHOLDS, prefs, storage, supported } from "../assets/js/wm/session.js";

const withGlobal = (key, value, fn) => {
  const had = Object.hasOwn(globalThis, key);
  const previous = globalThis[key];
  if (value === undefined) delete globalThis[key];
  else Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  try {
    return fn();
  } finally {
    if (had) Object.defineProperty(globalThis, key, { value: previous, configurable: true, writable: true });
    else delete globalThis[key];
  }
};

const makeMemoryStorage = () => {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
    _map: map,
  };
};

test("storage helpers fail silently when localStorage throws in private mode or full quota", () => {
  const throwingStorage = {
    getItem() { throw new Error("SecurityError: storage denied"); },
    setItem() { throw new Error("QuotaExceededError: storage full"); },
    removeItem() { throw new Error("SecurityError: storage denied"); },
  };

  withGlobal("localStorage", throwingStorage, () => {
    assert.equal(storage.read("any.key", "fallback"), "fallback");
    assert.equal(storage.write("any.key", "value"), false);
    assert.doesNotThrow(() => storage.remove("any.key"));

    /* Preferences fall back to safe defaults without throwing. */
    assert.equal(prefs.boot, true);
    assert.equal(prefs.lock, "10m");
    assert.equal(prefs.notify, true);
    assert.doesNotThrow(() => {
      prefs.boot = false;
      prefs.lock = "30m";
      prefs.notify = false;
    });
  });
});

test("supported() requires requestAnimationFrame, Map, matchMedia, and PointerEvent.prototype.pointerType", () => {
  const fullEnv = {
    requestAnimationFrame: () => 1,
    matchMedia: () => ({ matches: false }),
    window: { PointerEvent: { prototype: { pointerType: "" } } },
  };

  const runWith = (overrides) => {
    const env = { ...fullEnv, ...overrides };
    return withGlobal("requestAnimationFrame", env.requestAnimationFrame, () =>
      withGlobal("matchMedia", env.matchMedia, () =>
        withGlobal("window", env.window, () =>
          withGlobal("Map", overrides.hasOwnProperty("Map") ? overrides.Map : Map, () => supported()))));
  };

  assert.equal(runWith({}), true);
  assert.equal(runWith({ requestAnimationFrame: undefined }), false);
  assert.equal(runWith({ matchMedia: undefined }), false);
  assert.equal(runWith({ Map: undefined }), false);
  assert.equal(runWith({ window: {} }), false);
  assert.equal(runWith({ window: { PointerEvent: { prototype: {} } } }), false);
});

test("idle lock thresholds and stored lock/notify preferences validate and persist cleanly", () => {
  assert.deepEqual(LOCK_THRESHOLDS, { off: 0, "10m": 600000, "30m": 1800000 });
  const mem = makeMemoryStorage();

  withGlobal("localStorage", mem, () => {
    assert.equal(prefs.lock, "10m", "default idle lock threshold is 10m");
    prefs.lock = "off";
    assert.equal(mem.getItem(KEYS.lock), "off");
    assert.equal(prefs.lock, "off");

    prefs.lock = "30m";
    assert.equal(mem.getItem(KEYS.lock), "30m");
    assert.equal(prefs.lock, "30m");

    /* Unknown values are ignored on write and fall back to 10m if hand-edited in storage. */
    prefs.lock = "5m";
    assert.equal(prefs.lock, "30m");
    mem.setItem(KEYS.lock, "invalid");
    assert.equal(prefs.lock, "10m");

    /* Notification preference defaults to enabled ("1") and toggles with "0"/"1". */
    assert.equal(prefs.notify, true);
    prefs.notify = false;
    assert.equal(mem.getItem(KEYS.notify), "0");
    assert.equal(prefs.notify, false);
    prefs.notify = true;
    assert.equal(mem.getItem(KEYS.notify), "1");
    assert.equal(prefs.notify, true);
  });
});

test("runCommand handles move, center, resize, unmark, power, systemctl, and nop forms", () => {
  const calls = [];
  const returns = new Map();
  const wm = new Proxy({}, {
    get(_target, name) {
      return (...args) => {
        calls.push([name, ...args]);
        return returns.has(name) ? returns.get(name) : true;
      };
    },
  });

  const greeterCalls = [];
  const ctx = {
    workspaces: ["home", "writing", "projects"],
    apps: ["urxvt", "conky"],
    appLabel: (name) => name,
    wallpapers: ["black"],
    onWorkspaceRequest: () => {},
    keys: () => ({ setMode: () => true }),
    lock: () => ({ lock: () => true, reschedule: () => {} }),
    showGreeter: (mode) => { greeterCalls.push(mode); },
    openCms: () => {},
    openWiki: () => {},
    prefs: { lock: "10m", boot: true, notify: true },
    dunst: { notify: () => {} },
    announce: () => {},
  };

  /* move <left|right|up|down> */
  for (const dir of ["left", "right", "up", "down"]) {
    assert.equal(runCommand(wm, ctx, `move ${dir}`), "");
    assert.deepEqual(calls.at(-1), ["move", dir]);
  }
  returns.set("move", false);
  assert.equal(runCommand(wm, ctx, "move left"), "no room");
  returns.delete("move");

  /* move position center */
  assert.equal(runCommand(wm, ctx, "move position center"), "");
  assert.deepEqual(calls.at(-1), ["centerFloating"]);
  returns.set("centerFloating", false);
  assert.equal(runCommand(wm, ctx, "move position center"), "not floating");
  returns.delete("centerFloating");

  /* resize set <W> <H> */
  assert.equal(runCommand(wm, ctx, "resize set 640 420"), "");
  assert.deepEqual(calls.at(-1), ["resizeSet", 640, 420]);
  returns.set("resizeSet", false);
  assert.match(runCommand(wm, ctx, "resize set 0 0"), /usage: resize set WIDTH HEIGHT/);
  returns.delete("resizeSet");

  /* resize grow|shrink width|height [N] */
  assert.equal(runCommand(wm, ctx, "resize grow width"), "");
  assert.deepEqual(calls.at(-1), ["resize", "right", 5]);
  assert.equal(runCommand(wm, ctx, "resize shrink width 12"), "");
  assert.deepEqual(calls.at(-1), ["resize", "left", 12]);
  assert.equal(runCommand(wm, ctx, "resize grow height 8"), "");
  assert.deepEqual(calls.at(-1), ["resize", "down", 8]);
  assert.equal(runCommand(wm, ctx, "resize shrink height 6"), "");
  assert.deepEqual(calls.at(-1), ["resize", "up", 6]);
  assert.match(runCommand(wm, ctx, "resize stretch width 5"), /usage: resize grow\|shrink/);

  /* unmark [NAME] */
  assert.equal(runCommand(wm, ctx, "unmark alpha"), "");
  assert.deepEqual(calls.at(-1), ["unmark", "alpha"]);
  assert.equal(runCommand(wm, ctx, "unmark"), "");
  assert.deepEqual(calls.at(-1), ["unmark", undefined]);
  returns.set("unmark", false);
  assert.equal(runCommand(wm, ctx, "unmark missing"), "no such mark");
  returns.delete("unmark");

  /* reboot / poweroff / shutdown */
  assert.equal(runCommand(wm, ctx, "reboot"), "");
  assert.deepEqual(calls.at(-1), ["power", "reboot"]);
  assert.equal(runCommand(wm, ctx, "poweroff"), "");
  assert.deepEqual(calls.at(-1), ["power", "shutdown"]);
  assert.equal(runCommand(wm, ctx, "shutdown"), "");
  assert.deepEqual(calls.at(-1), ["power", "shutdown"]);

  /* systemctl suspend|hibernate|reboot|poweroff and restart lightdm */
  for (const [verb, expected] of [
    ["suspend", "suspend"],
    ["hibernate", "hibernate"],
    ["reboot", "reboot"],
    ["poweroff", "shutdown"],
  ]) {
    assert.equal(runCommand(wm, ctx, `systemctl ${verb}`), "");
    assert.deepEqual(calls.at(-1), ["power", expected]);
  }
  assert.equal(runCommand(wm, ctx, "systemctl restart lightdm"), "");
  assert.deepEqual(greeterCalls, ["login"]);
  assert.match(runCommand(wm, ctx, "systemctl status foo"), /usage: systemctl/);

  /* nop */
  const beforeNop = calls.length;
  assert.equal(runCommand(wm, ctx, "nop"), "");
  assert.equal(calls.length, beforeNop);
});
