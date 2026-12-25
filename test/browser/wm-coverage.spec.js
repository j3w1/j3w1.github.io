/* End-to-end Playwright coverage for boot/greeter resilience, idle lock guards,
   power toasts, responsive/bar rules, floating grips, keyboard bindings and modes,
   touch gestures, launcher ranking/navigation, terminal shell commands, conky,
   dunst notifications, help dialog, and accessibility guards. */

import { expect, test } from "@playwright/test";
import { startBrowserFixture } from "../browser-fixture-server.mjs";

let fixture;

test.beforeAll(async () => {
  fixture = await startBrowserFixture();
});

test.afterAll(async () => {
  await fixture.close();
});

const FIXED_TIME = new Date("2026-08-24T12:00:00Z");

const open = async (page, path = "/#home") => {
  await page.goto(`${fixture.frontendOrigin}${path}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("wm-active"));
};

const openWithGreeter = async (page, path = "/#home") => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
  });
  await page.goto(`${fixture.frontendOrigin}${path}`);
};

const openWithIdleLockReady = async (page, path = "/#home") => {
  const loaded = page.waitForResponse((res) => res.url().includes("/assets/js/wm/idle-lock.js") && res.ok());
  await open(page, path);
  await loaded;
  await page.waitForTimeout(50);
};

const openTouchContext = async (browser, options = {}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 800 },
    hasTouch: true,
    ...options,
  });
  const page = await context.newPage();
  const touchLoaded = page.waitForResponse((res) => res.url().includes("/assets/js/wm/touch.js") && res.ok());
  await open(page);
  await touchLoaded;
  await page.waitForTimeout(50);
  return { context, page };
};

const rect = (page, id) =>
  page.evaluate((windowId) => {
    const node = document.querySelector(`[data-wm-window="${windowId}"]`);
    if (!node || node.hidden) return null;
    return {
      x: Math.round(node.offsetLeft),
      y: Math.round(node.offsetTop),
      w: Math.round(node.offsetWidth),
      h: Math.round(node.offsetHeight),
    };
  }, id);

const gaps = (page) =>
  page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return {
      inner: Number.parseFloat(style.getPropertyValue("--gaps-inner")),
      outer: Number.parseFloat(style.getPropertyValue("--gaps-outer")),
    };
  });

const runLauncher = async (page, command) => {
  await page.evaluate(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && (active.matches("input, textarea, select") || active.isContentEditable)) {
      active.blur();
    }
  });
  await page.locator("body").press("/");
  await expect(page.locator("#command-launcher")).toBeVisible();
  await page.locator("#command-input").fill(command);
  await page.locator("#command-input").press("Enter");
};

const runShell = async (page, command, windowId = "home-terminal") => {
  const input = page.locator(`[data-wm-window="${windowId}"] .shell-input`);
  await input.click();
  await input.fill(command);
  await input.press("Enter");
};

/* ----------------------------------------------------- boot, login, power */

test("if greeter.js fails to load, curtains clears data-boot and starts the session", async ({ page }) => {
  await page.route("**/assets/js/wm/greeter.js*", (route) => route.abort("failed"));
  await openWithGreeter(page);
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("wm-active") &&
    !("boot" in document.documentElement.dataset));
  expect(await page.evaluate(() => localStorage.getItem("j3w1.wm.session"))).toBe("1");
  await expect(page.locator("#greeter")).toBeHidden();
  await expect(page.locator('[data-wm-window="home-terminal"]')).toBeVisible();
});

test("on mobile viewports, greeter login and nagbar apply touch-friendly sizing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openWithGreeter(page);
  await page.keyboard.press("x");
  await expect(page.locator("[data-login-screen]")).toBeVisible();

  const loginBox = await page.locator(".greeter-login").boundingBox();
  const panelBox = await page.locator(".greeter-panel").boundingBox();
  expect(loginBox.height).toBeGreaterThanOrEqual(44);
  expect(panelBox.width).toBeLessThanOrEqual(340.5);

  await page.locator(".greeter-login").click();
  await expect(page.locator("#greeter")).toBeHidden();

  await page.locator("#power-menu-toggle").click();
  const nagbar = page.locator("#power-menu");
  await expect(nagbar).toBeVisible();
  const nagStyle = await page.evaluate(() => {
    const bar = document.querySelector("#power-menu");
    const msg = bar.querySelector(".nagbar-message");
    const action = bar.querySelector(".nagbar-action");
    return {
      wrap: getComputedStyle(bar).flexWrap,
      msgBasis: getComputedStyle(msg).flexBasis,
      actionHeight: action.getBoundingClientRect().height,
    };
  });
  expect(nagStyle.wrap).toBe("wrap");
  expect(nagStyle.msgBasis).toBe("100%");
  expect(nagStyle.actionHeight).toBeGreaterThanOrEqual(40);
});

test("runPower emits i3exit toast and falls back to an error toast if power.js fails to load", async ({ page }) => {
  await open(page);
  await runLauncher(page, "i3exit suspend");
  await expect(page.locator("#dunst .dunst-toast").filter({ hasText: "i3exit suspend" })).toBeVisible();

  /* Reload with power.js aborted to clear the suspend curtain and verify the error toast fallback. */
  await page.route("**/assets/js/wm/power.js*", (route) => route.abort("failed"));
  await page.reload();
  await page.waitForFunction(() => document.documentElement.classList.contains("wm-active"));
  await runLauncher(page, "i3exit reboot");
  await expect(
    page.locator("#dunst .dunst-toast").filter({ hasText: "reboot: power management unavailable" }),
  ).toBeVisible();
});

/* ----------------------------------------------------- idle lock & guards */

test("idle lock defers while busy, locks when idle, emits i3lock toast, and respects activity and hidden tabs", async ({ page }) => {
  await page.clock.install({ time: FIXED_TIME });
  await openWithIdleLockReady(page);

  /* Busy deferral: opening #keyboard-help prevents locking when timer fires. */
  await page.locator("body").press("?");
  await expect(page.locator("#keyboard-help")).toBeVisible();
  await page.clock.fastForward(605_000);
  await expect(page.locator("#lockscreen")).toBeHidden();

  /* Closing the dialog allows the rescheduled 10m timer to fire and emit i3lock toast. */
  await page.keyboard.press("Escape");
  await expect(page.locator("#keyboard-help")).toBeHidden();
  await page.clock.fastForward(605_000);
  await expect(page.locator("#lockscreen")).toBeVisible();
  await expect(page.locator("#dunst .dunst-toast").filter({ hasText: "i3lock" })).toBeVisible();

  /* Unlock with a keystroke, verify user activity resets the idle timer. */
  await page.keyboard.press("a");
  await expect(page.locator("#lockscreen")).toBeHidden();
  await page.clock.fastForward(500_000);
  await page.mouse.move(260, 260);
  await page.clock.fastForward(200_000);
  await expect(page.locator("#lockscreen")).toBeHidden();
  await page.clock.fastForward(450_000);
  await expect(page.locator("#lockscreen")).toBeVisible();

  /* Unlock again, then hide the tab: hiding cancels the pending idle timer. */
  await page.keyboard.press("a");
  await expect(page.locator("#lockscreen")).toBeHidden();
  await page.clock.fastForward(300_000);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.fastForward(700_000);
  await expect(page.locator("#lockscreen")).toBeHidden();
});

test("idle lock refuses to arm when lock=off, under reduced motion, on coarse pointers, or in a hidden tab", async ({ browser }) => {
  /* Threshold off */
  {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem("j3w1.wm.lock", "off"));
    await page.clock.install({ time: FIXED_TIME });
    await openWithIdleLockReady(page);
    await page.clock.fastForward(1_900_000);
    await expect(page.locator("#lockscreen")).toBeHidden();
    await context.close();
  }

  /* Reduced motion */
  {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.clock.install({ time: FIXED_TIME });
    await openWithIdleLockReady(page);
    await page.clock.fastForward(700_000);
    await expect(page.locator("#lockscreen")).toBeHidden();
    await context.close();
  }

  /* Coarse pointer */
  {
    const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 800 } });
    const page = await context.newPage();
    await page.clock.install({ time: FIXED_TIME });
    await openWithIdleLockReady(page);
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    await page.clock.fastForward(700_000);
    await expect(page.locator("#lockscreen")).toBeHidden();
    await context.close();
  }

  /* Hidden tab at boot */
  {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    });
    await page.clock.install({ time: FIXED_TIME });
    await openWithIdleLockReady(page);
    await page.clock.fastForward(700_000);
    await expect(page.locator("#lockscreen")).toBeHidden();
    await context.close();
  }
});

/* ------------------------------------------- bar, responsive & workspace */

test("status bar timers pause when tab is hidden and resume on visibilitychange", async ({ page }) => {
  await page.clock.install({ time: FIXED_TIME });
  await open(page);
  const initialClock = await page.locator("#local-clock").getAttribute("datetime");

  await page.evaluate(() => {
    window.__visState = "hidden";
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => window.__visState,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });

  await page.clock.fastForward(15_000);
  expect(await page.locator("#local-clock").getAttribute("datetime")).toBe(initialClock);

  await page.evaluate(() => {
    window.__visState = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const resumedClock = await page.locator("#local-clock").getAttribute("datetime");
  expect(resumedClock).not.toBe(initialClock);

  await page.clock.fastForward(2_000);
  expect(await page.locator("#local-clock").getAttribute("datetime")).not.toBe(resumedClock);
});

test("landscape phones use compact bar tokens and hide secondary statuslines; narrow screens shrink workspace padding and scroll active link into view", async ({ browser }) => {
  /* Landscape phone (coarse pointer, <= 926px landscape) */
  {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
    });
    const page = await context.newPage();
    await open(page);
    const metrics = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return {
        coarse: matchMedia("(pointer: coarse)").matches,
        barHeight: root.getPropertyValue("--bar-height").trim(),
        titleHeight: root.getPropertyValue("--title-height").trim(),
        tabHeight: root.getPropertyValue("--wm-tab-height").trim(),
        terminalStatus: getComputedStyle(document.querySelector(".terminal-statusline")).display,
        appMenu: getComputedStyle(document.querySelector(".app-menu")).display,
      };
    });
    expect(metrics.coarse).toBe(true);
    expect(metrics.barHeight).toBe("32px");
    expect(metrics.titleHeight).toBe("26px");
    expect(metrics.tabHeight).toBe("38px");
    expect(metrics.terminalStatus).toBe("none");
    expect(metrics.appMenu).toBe("none");
    await context.close();
  }

  /* Narrow portrait phone (<= 420px): workspace-link padding 9px and active workspace scrolls into view */
  {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    await open(page);
    const padding = await page.evaluate(() => {
      const style = getComputedStyle(document.querySelector(".workspace-link"));
      return { left: style.paddingLeft, right: style.paddingRight };
    });
    expect(padding).toEqual({ left: "9px", right: "9px" });

    await page.locator("body").press("7");
    await expect(page).toHaveURL(/#about$/);
    const inView = await page.evaluate(() => {
      const strip = document.querySelector(".workspace-strip");
      const link = strip.querySelector('[data-workspace-link="about"]');
      const stripRect = strip.getBoundingClientRect();
      const linkRect = link.getBoundingClientRect();
      return {
        scrollable: strip.scrollWidth > strip.clientWidth,
        scrollLeft: strip.scrollLeft,
        withinStrip: linkRect.left >= stripRect.left - 1 && linkRect.right <= stripRect.right + 1,
      };
    });
    expect(inView.withinStrip).toBe(true);
    if (inView.scrollable) expect(inView.scrollLeft).toBeGreaterThan(0);
    await context.close();
  }
});

/* --------------------------------- floating focus mode & 8 resize grips */

test("Alt+Shift+Space toggles floating, Alt+Space switches tiling/floating focus, and floating windows expose 8 resize grips with 160x96 min size", async ({ page }) => {
  await open(page);
  await page.locator('[data-wm-window="home-terminal"]').focus();

  /* Without any floating window, Alt+Space does nothing. */
  await page.keyboard.press("Alt+Space");
  await expect(page.locator('[data-wm-window="home-terminal"]')).toHaveClass(/is-focused/);

  /* Float home-terminal with Alt+Shift+Space. */
  await page.keyboard.press("Alt+Shift+Space");
  await expect(page.locator('[data-wm-window="home-terminal"]')).toHaveClass(/is-floating/);

  /* All 8 resize grips appear on the focused floating window. */
  const grips = page.locator('[data-wm-layer="home"] .wm-grips');
  await expect(grips).toBeVisible();
  const gripSides = await grips.locator(".wm-grip").evaluateAll((nodes) =>
    nodes.map((node) => node.dataset.wmGrip).sort());
  expect(gripSides).toEqual(["e", "n", "ne", "nw", "s", "se", "sw", "w"]);

  /* Drag the SE grip outward to grow, then aggressively inward to verify 160x96 floor. */
  const before = await rect(page, "home-terminal");
  const se = await grips.locator('[data-wm-grip="se"]').boundingBox();
  await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2);
  await page.mouse.down();
  await page.mouse.move(se.x + se.width / 2 + 80, se.y + se.height / 2 + 60, { steps: 6 });
  await page.mouse.up();
  await page.waitForFunction(({ prevW, prevH }) => {
    const node = document.querySelector('[data-wm-window="home-terminal"]');
    return node.offsetWidth > prevW && node.offsetHeight > prevH;
  }, { prevW: before.w, prevH: before.h });

  const seSmall = await grips.locator('[data-wm-grip="se"]').boundingBox();
  await page.mouse.move(seSmall.x + seSmall.width / 2, seSmall.y + seSmall.height / 2);
  await page.mouse.down();
  await page.mouse.move(10, 10, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => {
    const node = document.querySelector('[data-wm-window="home-terminal"]');
    return node.offsetWidth === 160 && node.offsetHeight === 96;
  });
  const clamped = await rect(page, "home-terminal");
  expect(clamped.w).toBe(160);
  expect(clamped.h).toBe(96);

  /* Alt+Space switches focus from floating pool to tiling pool and back. */
  await page.keyboard.press("Alt+Space");
  await expect(page.locator('[data-wm-window="home-files"]')).toHaveClass(/is-focused/);
  await page.keyboard.press("Alt+Space");
  await expect(page.locator('[data-wm-window="home-terminal"]')).toHaveClass(/is-focused/);

  /* Alt+Shift+Space tiles it back. */
  await page.keyboard.press("Alt+Shift+Space");
  await expect(page.locator('[data-wm-window="home-terminal"]')).not.toHaveClass(/is-floating/);
});

/* ------------------------------------------- keyboard bindings & modes */

test("keyboard bindings cover move, split, stacked, back-and-forth move, scratchpad, urgent move, terminal spawn, dmenu, resize, system, and gaps modes", async ({ page }) => {
  await open(page);
  await page.locator('[data-wm-window="home-terminal"]').focus();

  /* Ctrl+Alt+2 moves window to workspace 2, stays on 1, and marks workspace 2 urgent. */
  await page.keyboard.press("Control+Alt+Digit2");
  await expect(page).toHaveURL(/#home$/);
  const writingLink = page.locator('.workspace-strip [data-workspace-link="writing"]');
  await expect(writingLink).toHaveClass(/is-urgent/);
  await expect(writingLink).toHaveAttribute("aria-label", /urgent/);

  /* Restore home and verify H/J/K/L window movement. */
  await page.keyboard.press("Shift+R");
  await page.locator('[data-wm-window="home-terminal"]').focus();
  await page.keyboard.press("Shift+L");
  await page.waitForFunction(() => {
    const a = document.querySelector('[data-wm-window="home-terminal"]');
    const b = document.querySelector('[data-wm-window="home-files"]');
    return a.offsetLeft > b.offsetLeft;
  });
  await page.keyboard.press("Shift+H");
  await page.waitForFunction(() => {
    const a = document.querySelector('[data-wm-window="home-terminal"]');
    const b = document.querySelector('[data-wm-window="home-files"]');
    return a.offsetLeft < b.offsetLeft;
  });
  await page.keyboard.press("Shift+J");
  await page.waitForFunction(() => {
    const a = document.querySelector('[data-wm-window="home-terminal"]');
    const b = document.querySelector('[data-wm-window="home-files"]');
    return a.offsetTop > b.offsetTop;
  });
  await page.keyboard.press("Shift+K");
  await page.waitForFunction(() => {
    const a = document.querySelector('[data-wm-window="home-terminal"]');
    const b = document.querySelector('[data-wm-window="home-files"]');
    return a.offsetTop < b.offsetTop;
  });

  /* Reset, then test v (splitv), b (splith), and s (stacked). */
  await page.keyboard.press("Shift+R");
  await page.locator('[data-wm-window="home-terminal"]').focus();
  await page.keyboard.press("v");
  await page.waitForFunction(() => {
    const a = document.querySelector('[data-wm-window="home-terminal"]');
    const b = document.querySelector('[data-wm-window="home-files"]');
    return a.offsetLeft === b.offsetLeft && a.offsetTop < b.offsetTop;
  });
  await page.keyboard.press("b");
  await page.waitForFunction(() => {
    const a = document.querySelector('[data-wm-window="home-terminal"]');
    const b = document.querySelector('[data-wm-window="home-files"]');
    return a.offsetTop === b.offsetTop && a.offsetLeft < b.offsetLeft;
  });
  await page.keyboard.press("s");
  const stackbar = page.locator('[data-wm-layer="home"] .wm-tabbar-stacked');
  await expect(stackbar).toBeVisible();
  await expect(stackbar.locator('[role="tab"]')).toHaveCount(2);
  await page.keyboard.press("e");

  /* ~ moves focused window to previous workspace and follows. */
  await page.locator("body").press("2");
  await expect(page).toHaveURL(/#writing$/);
  await page.locator('[data-wm-window="writing-index"]').focus();
  await page.keyboard.press("Shift+~");
  await expect(page).toHaveURL(/#home$/);
  await expect(page.locator('[data-wm-window="writing-index"]')).toBeVisible();
  await page.keyboard.press("Shift+R");

  /* _ moves to scratchpad, - shows and hides scratchpad. */
  await page.locator('[data-wm-window="home-terminal"]').focus();
  await page.keyboard.press("_");
  await expect(page.locator('[data-wm-window="home-terminal"]')).toBeHidden();
  await page.keyboard.press("-");
  await expect(page.locator('[data-wm-window="home-terminal"]')).toBeVisible();
  await expect(page.locator('[data-wm-window="home-terminal"]')).toHaveClass(/is-floating/);
  await page.keyboard.press("-");
  await expect(page.locator('[data-wm-window="home-terminal"]')).toBeHidden();
  await page.keyboard.press("Shift+R");

  /* d opens dmenu with ':' prefix. */
  await page.locator('[data-wm-window="home-terminal"]').focus();
  await page.keyboard.press("d");
  await expect(page.locator("#command-launcher")).toBeVisible();
  await expect(page.locator("#command-prefix")).toHaveText(":");
  await page.keyboard.press("Escape");

  /* Resize mode: h/l resizes by 5 ppt, Shift+ArrowRight by 10 ppt. */
  const widthBefore = (await rect(page, "home-terminal")).w;
  await page.locator('[data-wm-window="home-terminal"]').focus();
  await page.keyboard.press("r");
  await expect(page.locator("#wm-mode")).toHaveText("resize");
  await page.keyboard.press("l");
  await page.waitForFunction((w) => document.querySelector('[data-wm-window="home-terminal"]').offsetWidth > w, widthBefore);
  const widthAfter5 = (await rect(page, "home-terminal")).w;
  await page.keyboard.press("Shift+ArrowRight");
  await page.waitForFunction((w) => document.querySelector('[data-wm-window="home-terminal"]').offsetWidth > w, widthAfter5);
  const widthAfter15 = (await rect(page, "home-terminal")).w;
  expect(widthAfter15 - widthAfter5).toBeGreaterThan(widthAfter5 - widthBefore);
  await page.keyboard.press("Escape");
  await expect(page.locator("#wm-mode")).toBeHidden();

  /* Gaps mode: Escape leaves gaps + exits fullscreen; inner - / 0; outer + / - / 0 / Enter. */
  await page.locator('[data-wm-window="home-terminal"]').focus();
  await page.keyboard.press("f");
  await page.keyboard.press("Shift+G");
  await expect(page.locator("#wm-mode")).toContainText("Gaps: (o) outer, (i) inner");
  await page.keyboard.press("Escape");
  await expect(page.locator("#wm-mode")).toBeHidden();
  await expect(page.locator('[data-wm-window="home-files"]')).toBeVisible();

  await page.keyboard.press("Shift+G");
  await page.keyboard.press("i");
  await page.keyboard.press("-");
  expect((await gaps(page)).inner).toBe(9);
  await page.keyboard.press("0");
  expect((await gaps(page)).inner).toBe(0);
  await page.keyboard.press("Enter");
  await expect(page.locator("#wm-mode")).toBeHidden();

  await page.keyboard.press("Shift+G");
  await page.keyboard.press("o");
  await expect(page.locator("#wm-mode")).toContainText("Outer Gaps:");
  await page.keyboard.press("+");
  expect((await gaps(page)).outer).toBe(3);
  await page.keyboard.press("-");
  expect((await gaps(page)).outer).toBe(-2);
  await page.keyboard.press("0");
  expect((await gaps(page)).outer).toBe(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("#wm-mode")).toBeHidden();

  /* Alt+Enter spawns urxvt; plain Enter when workspace empty spawns urxvt. */
  await page.keyboard.press("Shift+R");
  await page.locator('[data-wm-window="home-files"]').focus();
  await page.keyboard.press("Alt+Enter");
  await expect(page.locator('[data-wm-window^="urxvt-"]')).toHaveCount(1);
  /* Focus window chrome (not the editable .shell-input) before closing with q. */
  await page.locator('[data-wm-window^="urxvt-"]').focus();
  await page.keyboard.press("q");
  await page.locator('[data-wm-window="home-terminal"]').focus();
  await page.keyboard.press("q");
  await page.locator('[data-wm-window="home-files"]').focus();
  await page.keyboard.press("q");
  await expect(page.locator('[data-wm-layer="home"] [data-wm-empty]')).toBeVisible();
  await page.locator("body").press("Enter");
  await expect(page.locator('[data-wm-window^="urxvt-"]')).toHaveCount(1);
  await page.locator('[data-wm-window^="urxvt-"]').focus();
  await page.keyboard.press("Shift+R");

  /* System mode: 0 -> l locks; 0 -> e logs out. */
  await page.locator('[data-wm-window="home-files"]').focus();
  await page.keyboard.press("0");
  await expect(page.locator("#wm-mode")).toContainText("(l)ock");
  await page.keyboard.press("l");
  await expect(page.locator("#wm-mode")).toBeHidden();
  await expect(page.locator("#lockscreen")).toBeVisible();
  await page.keyboard.press("a");
  await expect(page.locator("#lockscreen")).toBeHidden();

  await page.locator('[data-wm-window="home-files"]').focus();
  await page.keyboard.press("0");
  await page.keyboard.press("e");
  await expect(page.locator("#wm-mode")).toBeHidden();
  await expect(page.locator("#greeter")).toBeVisible();
  await expect(page.locator("[data-login-screen]")).toBeVisible();
});

test("Enter on a focused pane activates its selected item", async ({ page }) => {
  await open(page, "/#projects");
  await page.locator('[data-wm-window="projects-table"]').focus();
  await expect(page.locator('[data-wm-window="projects-table"]')).toHaveClass(/is-focused/);
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-wm-window="projects-detail"]')).toHaveClass(/is-focused/);
});

/* --------------------------------------------------------- touch gestures */

test("touch gestures handle workspace swipe, resistance, guards, long-press float, titlebar contextmenu suppression, and visualViewport offset", async ({ browser }) => {
  const { context, page } = await openTouchContext(browser);

  const swipe = (targetSelector, { startX, startY, moves, endX, endY, pointerId = 1 }) =>
    page.evaluate(({ targetSelector: sel, startX: sx, startY: sy, moves: steps, endX: ex, endY: ey, pointerId: pid }) => {
      const target = document.querySelector(sel) || document.body;
      const fire = (type, x, y, id = pid) => target.dispatchEvent(new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerType: "touch",
        isPrimary: true,
        pointerId: id,
        clientX: x,
        clientY: y,
      }));
      fire("pointerdown", sx, sy);
      const transforms = [];
      for (const [mx, my, extra] of steps) {
        if (extra === "second-finger") {
          fire("pointerdown", mx, my, 2);
        } else {
          fire("pointermove", mx, my);
          transforms.push(document.querySelector(".desktop-shell").style.transform);
        }
      }
      fire("pointerup", ex, ey);
      return transforms;
    }, { targetSelector, startX, startY, moves, endX, endY, pointerId });

  /* Boundary swipe right on home: 0.08x resistance and stays on #home. */
  const boundaryTransforms = await swipe(".desktop-shell", {
    startX: 120, startY: 400, moves: [[220, 400]], endX: 220, endY: 400,
  });
  expect(boundaryTransforms[0]).toBe("translate3d(8px, 0px, 0px)");
  await expect(page).toHaveURL(/#home$/);

  /* Swipe left switches home -> writing with 0.35x drag resistance and workspace toast. */
  const dragTransforms = await swipe(".desktop-shell", {
    startX: 300, startY: 400, moves: [[200, 400]], endX: 180, endY: 400,
  });
  expect(dragTransforms[0]).toBe("translate3d(-35px, 0px, 0px)");
  await expect(page).toHaveURL(/#writing$/);
  await expect(page.locator("#dunst .dunst-toast").filter({ hasText: "workspace 2:writing" })).toBeVisible();

  /* Short high-velocity flick (>= 24px, < 56px, >= 0.5 px/ms) switches back writing -> home, then back to writing. */
  await swipe(".desktop-shell", {
    startX: 150, startY: 400, moves: [[185, 400]], endX: 185, endY: 400,
  });
  await expect(page).toHaveURL(/#home$/);
  await swipe(".desktop-shell", {
    startX: 250, startY: 400, moves: [[215, 400]], endX: 215, endY: 400,
  });
  await expect(page).toHaveURL(/#writing$/);

  /* Edge dead-zone (<24px) ignores swipe. */
  await swipe(".desktop-shell", {
    startX: 10, startY: 400, moves: [[200, 400]], endX: 200, endY: 400,
  });
  await expect(page).toHaveURL(/#writing$/);

  /* Vertical axis lock abandons horizontal switch. */
  await swipe(".desktop-shell", {
    startX: 300, startY: 400, moves: [[292, 420], [160, 420]], endX: 160, endY: 420,
  });
  await expect(page).toHaveURL(/#writing$/);

  /* Second finger cancels swipe. */
  await swipe(".desktop-shell", {
    startX: 300, startY: 400, moves: [[260, 400], [200, 400, "second-finger"], [160, 400]], endX: 160, endY: 400,
  });
  await expect(page).toHaveURL(/#writing$/);

  /* Swipe starting inside an input stands down. */
  await page.locator("body").press("1");
  await expect(page).toHaveURL(/#home$/);
  await swipe('[data-wm-window="home-terminal"] .shell-input', {
    startX: 260, startY: 200, moves: [[120, 200]], endX: 120, endY: 200,
  });
  await expect(page).toHaveURL(/#home$/);

  /* Swipe inside horizontally scrollable .table-scroller stands down when scrolled mid-table. */
  await page.locator("body").press("3");
  await expect(page).toHaveURL(/#projects$/);
  await page.evaluate(() => {
    const scroller = document.querySelector("#projects .table-scroller");
    scroller.scrollLeft = 40;
  });
  await swipe("#projects .table-scroller", {
    startX: 300, startY: 300, moves: [[150, 300]], endX: 150, endY: 300,
  });
  await expect(page).toHaveURL(/#projects$/);

  /* Long-pressing a titlebar for 450ms vibrates 12ms and floats the window. */
  await page.locator("body").press("1");
  await expect(page).toHaveURL(/#home$/);
  await page.evaluate(() => {
    window.__vibrated = [];
    navigator.vibrate = (ms) => { window.__vibrated.push(ms); return true; };
    const titlebar = document.querySelector('[data-wm-window="home-terminal"] .window-titlebar');
    const box = titlebar.getBoundingClientRect();
    titlebar.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      pointerType: "touch",
      isPrimary: true,
      pointerId: 5,
      clientX: box.left + 40,
      clientY: box.top + box.height / 2,
    }));
  });
  await page.waitForTimeout(520);
  await expect(page.locator('[data-wm-window="home-terminal"]')).toHaveClass(/is-floating/);
  expect(await page.evaluate(() => window.__vibrated)).toEqual([12]);

  /* Coarse-pointer contextmenu on .window-titlebar is suppressed. */
  const suppressed = await page.evaluate(() => {
    const titlebar = document.querySelector('[data-wm-window="home-terminal"] .window-titlebar');
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    titlebar.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(suppressed).toBe(true);

  /* visualViewport resize updates --vv-offset. */
  const vvOffset = await page.evaluate(() => {
    if (!window.visualViewport) return null;
    window.visualViewport.dispatchEvent(new Event("resize"));
    return document.documentElement.style.getPropertyValue("--vv-offset");
  });
  if (vvOffset !== null) expect(vvOffset).toMatch(/^\d+(\.\d+)?px$/);

  await context.close();

  /* Under reduced motion, swipe does not set a drag transform on .desktop-shell. */
  const rm = await openTouchContext(browser, { reducedMotion: "reduce" });
  const rmTransform = await rm.page.evaluate(() => {
    const shell = document.querySelector(".desktop-shell");
    const fire = (type, x) => shell.dispatchEvent(new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerType: "touch",
      isPrimary: true,
      pointerId: 1,
      clientX: x,
      clientY: 400,
    }));
    fire("pointerdown", 300);
    fire("pointermove", 200);
    const value = shell.style.transform;
    fire("pointerup", 200);
    return value;
  });
  expect(rmTransform).toBe("");
  await rm.context.close();
});

/* -------------------------------------------------------- dmenu launcher */

test("launcher ranks exact/prefix/substring/alias matches, supports arrow wrap, pointerenter hover, i3-msg fall-through, and Escape focus restore", async ({ page }) => {
  await open(page);
  const triggerTarget = page.locator('[data-wm-window="home-files"]');
  await triggerTarget.focus();

  await page.keyboard.press("/");
  const input = page.locator("#command-input");
  const options = page.locator('#command-results [role="option"]');
  await expect(input).toBeFocused();

  /* Exact match outranks subsequence ("exec feh" vs "exec neofetch"). */
  await input.fill("exec feh");
  await expect(options.first()).toHaveText("exec feh");

  /* Alias match finds "scratchpad show" when searching "minimize". */
  await input.fill("minimize");
  await expect(options.first()).toHaveText("scratchpad show");

  /* Arrow keys wrap and update aria-activedescendant. */
  await input.fill("lock ");
  const count = await options.count();
  expect(count).toBeGreaterThanOrEqual(3);
  await expect(input).toHaveAttribute("aria-activedescendant", "command-result-0");
  await input.press("ArrowUp");
  await expect(input).toHaveAttribute("aria-activedescendant", `command-result-${count - 1}`);
  await input.press("ArrowDown");
  await expect(input).toHaveAttribute("aria-activedescendant", "command-result-0");
  await input.press("ArrowRight");
  await expect(input).toHaveAttribute("aria-activedescendant", "command-result-1");
  await input.press("ArrowLeft");
  await expect(input).toHaveAttribute("aria-activedescendant", "command-result-0");

  /* pointerenter selects an option without stealing focus from #command-input. */
  await options.nth(2).dispatchEvent("pointerenter");
  await expect(options.nth(2)).toHaveClass(/is-selected/);
  await expect(options.nth(2)).toHaveAttribute("aria-selected", "true");
  await expect(input).toHaveAttribute("aria-activedescendant", "command-result-2");
  await expect(input).toBeFocused();

  /* Escape closes launcher and restores focus to the element active before opening. */
  await input.press("Escape");
  await expect(page.locator("#command-launcher")).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.dataset?.wmWindow)).toBe("home-files");

  /* Unmatched input falls through to i3-msg; errors are announced. */
  await runLauncher(page, "gaps inner all set 20");
  expect((await gaps(page)).inner).toBe(20);
  await runLauncher(page, "frobnicate");
  await expect(page.locator("#workspace-announcer")).toHaveText("i3-msg: unknown command: frobnicate");
});

/* -------------------------------------------------------- terminal shell */

test("terminal supports completion, history, Ctrl+C, and built-in commands", async ({ page }) => {
  await page.addInitScript(() => {
    window.__openedTabs = [];
    window.open = (url, target, features) => {
      window.__openedTabs.push({ url, target, features });
      return null;
    };
  });
  await open(page);
  const terminal = page.locator('[data-wm-window="home-terminal"]');
  const input = terminal.locator(".shell-input");

  /* pwd & cd */
  await runShell(page, "pwd");
  await expect(terminal).toContainText("/home/j3w1");
  await runShell(page, "cd writing");
  await runShell(page, "pwd");
  await expect(terminal).toContainText("/home/j3w1/writing");
  await runShell(page, "cd ..");

  /* Tab completion: single command match, multiple command matches, and directory entry. */
  await input.fill("whoa");
  await input.press("Tab");
  await expect(input).toHaveValue("whoami");
  await input.fill("c");
  await input.press("Tab");
  await expect(terminal).toContainText("clear");
  await input.fill("cat READ");
  await input.press("Tab");
  await expect(input).toHaveValue("cat README");

  /* Ctrl+C echoes <input>^C and clears input. */
  await input.fill("aborted cmd");
  await input.press("Control+c");
  await expect(terminal).toContainText("aborted cmd^C");
  await expect(input).toHaveValue("");

  /* ArrowUp / ArrowDown walk command history. */
  await runShell(page, "echo alpha beta");
  await expect(terminal).toContainText("alpha beta");
  await runShell(page, "echo gamma");
  await input.press("ArrowUp");
  await expect(input).toHaveValue("echo gamma");
  await input.press("ArrowUp");
  await expect(input).toHaveValue("echo alpha beta");
  await input.press("ArrowDown");
  await expect(input).toHaveValue("echo gamma");
  await input.press("ArrowDown");
  await expect(input).toHaveValue("");

  /* clear removes prior output; whoami still prints authored identity lines. */
  await runShell(page, "clear");
  expect(await terminal.locator(".terminal-buffer > *").count()).toBe(1);
  await runShell(page, "whoami");
  await expect(terminal.locator(".identity-output")).toBeVisible();

  /* keys, date, tree, xrandr, screenlayout, uname, hostname, uptime */
  await runShell(page, "keys");
  await expect(terminal).toContainText("Shift + R");
  await runShell(page, "date");
  await expect(terminal).toContainText(String(new Date().getFullYear()));
  await runShell(page, "tree");
  await expect(terminal).toContainText("writing/");
  await expect(terminal).toContainText("elsewhere/");
  await runShell(page, "xrandr");
  await expect(terminal).toContainText("Screen 0:");
  await expect(terminal).toContainText("screenlayout");
  await runShell(page, "screenlayout");
  await expect(terminal.locator(".terminal-dotfile").last()).toContainText("xrandr");
  await runShell(page, "uname");
  await expect(terminal).toContainText("Linux");
  await runShell(page, "uname -a");
  await expect(terminal).toContainText("6.12.4-1-MANJARO");
  await runShell(page, "hostname");
  await expect(terminal).toContainText("manjaro");
  await runShell(page, "uptime");
  await expect(terminal).toContainText("1 user (session uptime)");

  /* wiki and open <link|workspace|entry> */
  await runShell(page, "wiki");
  await runShell(page, "open elsewhere/github");
  const opened = await page.evaluate(() => window.__openedTabs);
  expect(opened.some((entry) => entry.url === "/wiki/" && entry.features === "noopener")).toBe(true);
  expect(opened.some((entry) => entry.url.includes("github.com") && entry.features === "noopener")).toBe(true);

  await runShell(page, "open projects");
  await expect(page).toHaveURL(/#projects$/);
  await page.locator("body").press("1");
  await runShell(page, "open writing/fixture-essay");
  await expect(page).toHaveURL(/#writing\/fixture-essay$/);
  await page.locator("body").press("1");

  /* dmenu from terminal */
  await runShell(page, "dmenu");
  await expect(page.locator("#command-launcher")).toBeVisible();
  await page.keyboard.press("Escape");

  /* dunstctl close-all */
  await runShell(page, "notify-send test-toast");
  await expect(page.locator("#dunst .dunst-toast")).toHaveCount(1);
  await runShell(page, "dunstctl close-all");
  await expect(page.locator("#dunst .dunst-toast")).toHaveCount(0);

  /* Spawning apps from shell: neofetch, htop, cmatrix, feh, conky */
  for (const app of ["neofetch", "htop", "cmatrix", "feh", "conky"]) {
    await runShell(page, app);
    await expect(page.locator(`[data-wm-window^="${app}-"]`)).toBeVisible();
  }

  /* exit closes a spawned terminal; logout ends session and opens login screen. */
  await page.locator('[data-wm-window="home-files"]').focus();
  await page.keyboard.press("Shift+R");
  await page.locator('[data-wm-window="home-files"]').focus();
  await page.keyboard.press("Alt+Enter");
  const spawnedId = await page.locator('[data-wm-window^="urxvt-"]').getAttribute("data-wm-window");
  await runShell(page, "exit", spawnedId);
  await expect(page.locator(`[data-wm-window="${spawnedId}"]`)).toHaveCount(0);

  await runShell(page, "logout");
  await expect(page.locator("#greeter")).toBeVisible();
  await expect(page.locator("[data-login-screen]")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("j3w1.wm.session"))).toBeNull();
});

/* ------------------------------------------- conky & mid-import app kill */

test("conky spawns floating, sticky, borderless at top-right with Chinese date and browser readings", async ({ page }) => {
  await open(page);
  await runLauncher(page, "exec conky");
  const conky = page.locator('[data-wm-window^="conky-"]');
  await expect(conky).toBeVisible();
  await expect(conky).toHaveClass(/is-floating/);
  await expect(conky).toHaveClass(/wm-border-none/);

  const box = await conky.boundingBox();
  const layer = await page.locator('[data-wm-layer="home"]').boundingBox();
  expect(Math.round(box.width)).toBe(300);
  expect(Math.round(box.height)).toBe(420);
  expect(Math.abs((box.x + box.width) - (layer.x + layer.width - 25))).toBeLessThanOrEqual(2);
  expect(Math.abs(box.y - (layer.y + 13))).toBeLessThanOrEqual(2);

  await expect(conky.locator(".conky-weekday")).toHaveAttribute("lang", "zh");
  await expect(conky.locator(".conky-month")).toHaveAttribute("lang", "zh");
  await expect(conky).toContainText("Manjaro Linux");
  await expect(conky).toContainText("j3w1@manjaro");
  await expect(conky).toContainText("j3w1.github.io");
  await expect(conky).toContainText("uptime");

  /* Sticky: remains visible after switching to another workspace. */
  await page.locator("body").press("2");
  await expect(page).toHaveURL(/#writing$/);
  await expect(conky).toBeVisible();
});

test("killing a spawned app while its lazy module is still loading calls destroy() and discards it", async ({ page }) => {
  let releaseImport;
  const importHeld = new Promise((resolve) => { releaseImport = resolve; });
  let requestSeen;
  const seenPromise = new Promise((resolve) => { requestSeen = resolve; });

  await page.route("**/assets/js/wm/apps/cmatrix.js*", async (route) => {
    requestSeen();
    await importHeld;
    await route.fulfill({
      status: 200,
      contentType: "text/javascript; charset=utf-8",
      body: "export const createMatrix = () => ({ destroy() { window.__midImportDestroyed = true; } });",
    });
  });

  await open(page);
  await runLauncher(page, "exec cmatrix");
  await seenPromise;
  await expect(page.locator('[data-wm-window^="cmatrix-"]')).toHaveCount(1);

  /* Kill the window before the lazy module resolves. */
  await page.keyboard.press("q");
  await expect(page.locator('[data-wm-window^="cmatrix-"]')).toHaveCount(0);

  releaseImport();
  await page.waitForFunction(() => window.__midImportDestroyed === true);
  await expect(page.locator('[data-wm-window^="cmatrix-"]')).toHaveCount(0);
});

/* ------------------------------------------- dunst notifications & prefs */

test("dunst enforces max 4 visible, 400ms rate limit, timeouts, critical persistence, click/Ctrl+Space dismiss, and notify/lock prefs", async ({ page }) => {
  await page.clock.install({ time: FIXED_TIME });
  await open(page);

  /* Live Ctrl+Space dismisses notifications, and notify/lock commands persist settings. */
  await runShell(page, "notify-send live-toast");
  await expect(page.locator("#dunst .dunst-toast")).toHaveCount(1);
  await page.locator('[data-wm-window="home-files"]').focus();
  await page.keyboard.press("Control+Space");
  await expect(page.locator("#dunst .dunst-toast")).toHaveCount(0);

  await runLauncher(page, "lock 30m");
  expect(await page.evaluate(() => localStorage.getItem("j3w1.wm.lock"))).toBe("30m");
  await runLauncher(page, "notify off");
  expect(await page.evaluate(() => localStorage.getItem("j3w1.wm.notify"))).toBe("0");
  await runShell(page, "notify-send suppressed-toast");
  await expect(page.locator("#dunst .dunst-toast")).toHaveCount(0);
  await page.clock.fastForward(500);
  await runLauncher(page, "notify on");
  expect(await page.evaluate(() => localStorage.getItem("j3w1.wm.notify"))).toBe("1");
  await expect(page.locator("#dunst .dunst-toast").filter({ hasText: "dunst enabled" })).toBeVisible();

  /* Direct installNotify checks with a non-inert container verify eviction, rate-limit, timeouts, critical, and click dismiss. */
  const setupResult = await page.evaluate(async () => {
    const html = await fetch("/index.html").then((r) => r.text());
    const token = html.match(/boot\.js\?v=([A-Za-z0-9]+)/)[1];
    const { installNotify } = await import(`/assets/js/wm/notify.js?v=${token}`);
    const box = document.createElement("div");
    box.id = "test-dunst";
    document.body.append(box);
    window.__testDunst = installNotify({ container: box });

    /* Rate limit: two distinct normal toasts within 400ms drop the second; updating same key succeeds. */
    window.__testDunst.notify("first", { key: "k1" });
    window.__testDunst.notify("dropped", { key: "k2" });
    window.__testDunst.notify("first-updated", { key: "k1" });
    return [...box.querySelectorAll(".dunst-summary")].map((n) => n.textContent);
  });
  expect(setupResult).toEqual(["first-updated"]);

  /* Default timeout (2600ms) dismisses normal toast. */
  await page.clock.fastForward(2700);
  expect(await page.locator("#test-dunst .dunst-toast").count()).toBe(0);

  /* Max 4 visible: emit 5 distinct toasts spaced 500ms apart -> oldest evicted. */
  for (let i = 1; i <= 5; i += 1) {
    await page.clock.fastForward(500);
    await page.evaluate((n) => {
      window.__testDunst.notify(`msg-${n}`, { key: `m${n}`, timeout: 10_000 });
    }, i);
  }
  const visible5 = await page.locator("#test-dunst .dunst-summary").allTextContents();
  expect(visible5).toEqual(["msg-2", "msg-3", "msg-4", "msg-5"]);

  /* Clicking a toast dismisses that toast. */
  await page.locator("#test-dunst .dunst-toast").first().click();
  expect(await page.locator("#test-dunst .dunst-summary").allTextContents()).toEqual(["msg-3", "msg-4", "msg-5"]);

  /* Application timeout (10s) expires after 10s; critical stays indefinitely until closed. */
  await page.clock.fastForward(500);
  await page.evaluate(() => {
    window.__testDunst.notify("crit-msg", { key: "crit", urgency: "critical" });
  });
  await page.clock.fastForward(12_000);
  expect(await page.locator("#test-dunst .dunst-summary").allTextContents()).toEqual(["crit-msg"]);

  await page.evaluate(() => window.__testDunst.destroy());
});

test("dunst scales default toast timeout by 1.5x under prefers-reduced-motion", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.clock.install({ time: FIXED_TIME });
  await open(page);

  await page.evaluate(async () => {
    const html = await fetch("/index.html").then((r) => r.text());
    const token = html.match(/boot\.js\?v=([A-Za-z0-9]+)/)[1];
    const { installNotify } = await import(`/assets/js/wm/notify.js?v=${token}`);
    const box = document.createElement("div");
    box.id = "rm-dunst";
    document.body.append(box);
    window.__rmDunst = installNotify({ container: box });
    window.__rmDunst.notify("slow-toast", { key: "slow" });
  });

  await page.clock.fastForward(3000);
  expect(await page.locator("#rm-dunst .dunst-toast").count()).toBe(1);
  await page.clock.fastForward(1000);
  expect(await page.locator("#rm-dunst .dunst-toast").count()).toBe(0);

  await page.evaluate(() => window.__rmDunst.destroy());
  await context.close();
});

/* ------------------------------------------- help dialog & accessibility */

test("help dialog opens with ? or launcher, populates bindings, and restores focus on close button, Escape, and cancel", async ({ page }) => {
  await open(page);
  const files = page.locator('[data-wm-window="home-files"]');
  await files.focus();

  await page.keyboard.press("?");
  const dialog = page.locator("#keyboard-help");
  await expect(dialog).toBeVisible();
  expect(await dialog.locator("#help-bindings dt").count()).toBeGreaterThan(20);
  await expect(dialog.locator("#help-bindings")).toContainText("resize mode");

  /* Close via × button restores focus. */
  await dialog.locator("[data-close-help]").click();
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.dataset?.wmWindow)).toBe("home-files");

  /* Open via launcher "help" and close via Escape restores focus. */
  await files.focus();
  await runLauncher(page, "help");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.dataset?.wmWindow)).toBe("home-files");

  /* Dialog cancel event closes and restores focus. */
  await files.focus();
  await page.keyboard.press("?");
  await expect(dialog).toBeVisible();
  await page.evaluate(() => {
    document.querySelector("#keyboard-help").dispatchEvent(new Event("cancel", { cancelable: true }));
  });
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.dataset?.wmWindow)).toBe("home-files");
});

test("skip link tracks active workspace and moves focus there, and shortcuts pause inside editable controls", async ({ page }) => {
  await open(page);
  const skip = page.locator("[data-skip-link]");
  await expect(skip).toHaveAttribute("href", "#home");
  await page.locator("body").press("2");
  await expect(skip).toHaveAttribute("href", "#writing");
  await skip.focus();
  await skip.click();
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("writing");

  /* Shortcuts pause while typing in input, textarea, select, and contentEditable. */
  await page.locator("body").press("1");
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "editable-probe";
    host.innerHTML = '<input id="p-input"><textarea id="p-ta"></textarea><select id="p-sel"><option>a</option></select><div id="p-ce" contenteditable="true" tabindex="0"></div>';
    document.body.append(host);
  });

  for (const selector of ["#p-input", "#p-ta", "#p-sel", "#p-ce"]) {
    await page.locator(selector).focus();
    await page.keyboard.press("2");
    await page.keyboard.press("?");
    await page.keyboard.press("/");
    await expect(page).toHaveURL(/#home$/);
    await expect(page.locator("#keyboard-help")).toBeHidden();
    await expect(page.locator("#command-launcher")).toBeHidden();
  }
});
