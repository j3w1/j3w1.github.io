/* End-to-end Playwright coverage for the Vue 3.5 + @j3w1/ui 5.2.0 Arch Linux
   i3-wm desktop renovation: all 18 new features, OS-authentic text selection,
   J3ScrollArea scrollbars, 6:elsewhere terminal selection/copy, J3FileBrowser
   New tab active-tab sync, and desktop/phone layout invariants. */

import { expect, test } from "@playwright/test";
import { startBrowserFixture } from "../browser-fixture-server.mjs";

let fixture;

test.beforeAll(async () => {
  fixture = await startBrowserFixture();
});

test.afterAll(async () => {
  await fixture?.close();
});

const open = async (page, path = "/#home") => {
  await page.goto(`${fixture.frontendOrigin}${path}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("wm-active"));
};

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

test("titlebar controls stay flush with 0px overhang, toggle via title_controls, and expose right-click context menu", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);

  /* Flush 0px titlebar button overhang check */
  const overhang = await page.evaluate(() => {
    const title = document.querySelector('[data-wm-window="home-terminal"] .wm-title');
    const tb = title.getBoundingClientRect();
    return [...title.querySelectorAll(".wm-mark")].map((btn) => {
      const r = btn.getBoundingClientRect();
      return {
        top: Math.max(0, tb.top - r.top),
        bottom: Math.max(0, r.bottom - tb.bottom),
        right: Math.max(0, r.right - tb.right),
      };
    });
  });
  expect(overhang.length).toBe(3);
  for (const m of overhang) {
    expect(m.top).toBeLessThanOrEqual(0.5);
    expect(m.bottom).toBeLessThanOrEqual(0.5);
    expect(m.right).toBeLessThanOrEqual(0.5);
  }

  /* title_controls off / on */
  await runLauncher(page, "title_controls off");
  await expect(page.locator('[data-wm-window="home-terminal"] .wm-marks')).toHaveCount(0);
  await runLauncher(page, "title_controls on");
  await expect(page.locator('[data-wm-window="home-terminal"] .wm-marks')).toHaveCount(1);

  /* Right-click titlebar context menu */
  await page.locator('[data-wm-window="home-terminal"] .wm-title').click({ button: "right" });
  const ctx = page.locator(".wm-ctx");
  await expect(ctx).toBeVisible();
  await ctx.getByRole("menuitem", { name: "Tabbed" }).click();
  await expect(page.locator('[data-wm-layer="home"] .wm-tabbar')).toBeVisible();
  await expect(ctx).toBeHidden();
});

test("scratchpad pill popover, dynamic workspaces 8-10, rename workspace, and picom/bar/focus_follows_mouse commands work", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);

  /* Send window to scratchpad -> [scratch: 1] pill + popover restore */
  await page.locator('[data-wm-window="home-terminal"]').focus();
  await page.keyboard.press("Shift+_");
  const scratchBtn = page.getByRole("button", { name: "Scratchpad windows" });
  await expect(scratchBtn).toBeVisible();
  await expect(scratchBtn).toContainText("scratch: 1");
  await scratchBtn.click();
  await expect(page.locator(".wm-scratch-pop")).toBeVisible();
  await page.locator(".wm-scratch-pop .wm-pop-list button").first().click();
  await expect(page.locator('[data-wm-window="home-terminal"]')).toBeVisible();

  /* Dynamic workspace 8 + rename workspace */
  await page.locator("body").press("8");
  await expect(page.locator('[data-workspace-link="ws8"]')).toBeVisible();
  await runLauncher(page, "rename workspace to lab");
  await expect(page.locator('[data-workspace-link="ws8"]')).toContainText("8:lab");

  /* Switch back to 1:home and verify picom dim, bar position bottom, focus_follows_mouse */
  await page.locator("body").press("1");
  await runLauncher(page, "picom dim on");
  await expect(page.locator(".wm")).toHaveAttribute("data-dim", "true");
  await runLauncher(page, "bar position bottom");
  await expect(page.locator(".wm")).toHaveAttribute("data-bar-pos", "bottom");
  await runLauncher(page, "bar position top");
  await expect(page.locator(".wm")).toHaveAttribute("data-bar-pos", "top");
  await runLauncher(page, "focus_follows_mouse on");
  await expect(page.locator("#dunst")).toContainText("focus_follows_mouse on");
});

test("drag-to-tile threshold ignores short jitters, drag-to-tile splits/tabs, and drop-on-workspace moves windows", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);

  const term = page.locator('[data-wm-window="home-terminal"]');
  const title = term.locator(".wm-title");
  const tb = await title.boundingBox();

  /* Short 8px jitter (< 18px threshold) must NOT detach tiled window into floating */
  await page.mouse.move(tb.x + 40, tb.y + tb.height / 2);
  await page.mouse.down();
  await page.mouse.move(tb.x + 48, tb.y + tb.height / 2, { steps: 3 });
  await page.mouse.up();
  await expect(term).not.toHaveClass(/is-floating/);

  /* Drag home-terminal titlebar onto center of home-files to tab them */
  const files = page.locator('[data-wm-window="home-files"]');
  const fb = await files.boundingBox();
  await page.mouse.move(tb.x + 40, tb.y + tb.height / 2);
  await page.mouse.down();
  await page.mouse.move(fb.x + fb.width * 0.5, fb.y + fb.height * 0.5, { steps: 8 });
  await expect(page.locator('.wm-drop[data-zone="center"]')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('[data-wm-layer="home"] .wm-tabbar')).toBeVisible();

  /* Restore default, spawn neofetch, and drop its titlebar onto workspace 2 pill */
  await page.locator("body").press("Shift+R");
  await runLauncher(page, "exec neofetch");
  const nf = page.locator('[data-wm-window^="neofetch-"]');
  await expect(nf).toBeVisible();
  const ntb = await nf.locator(".wm-title").boundingBox();
  const ws2 = await page.locator('[data-workspace-link="writing"]').boundingBox();
  await page.mouse.move(ntb.x + 30, ntb.y + ntb.height / 2);
  await page.mouse.down();
  await page.mouse.move(ws2.x + ws2.width / 2, ws2.y + ws2.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(nf).toBeHidden();
  await page.locator("body").press("2");
  await expect(nf).toBeVisible();
});

test("live ~/.config/i3/config Vim edit + Shift+C reload applies new gaps; interactive Vim search/navigation works", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);

  await runShell(page, "vim ~/.config/i3/config");
  const vimWin = page.locator('[data-wm-window^="vim-"]');
  await expect(vimWin).toBeVisible();

  /* Navigate with j/k/G/gg and search with /gaps */
  const vimBox = vimWin.locator(".wm-vim");
  await vimBox.focus();
  await page.keyboard.press("j");
  await page.keyboard.press("G");
  await page.keyboard.press("g");
  await page.keyboard.press("g");
  await page.keyboard.press("/");
  const searchInput = vimWin.locator(".wm-mode--cmd input");
  await searchInput.fill("gaps");
  await searchInput.press("Enter");
  await expect(vimWin.locator(".wm-hl").first()).toBeVisible();

  /* Enter INSERT mode, change gaps inner 14 -> gaps inner 28, Esc, :w, then Shift+C */
  await vimBox.focus();
  await page.keyboard.press("i");
  const editor = vimWin.locator(".wm-vim-edit");
  await expect(editor).toBeVisible();
  const text = await editor.inputValue();
  await editor.fill(text.replace("gaps inner 14", "gaps inner 28"));
  await editor.press("Escape");
  await vimBox.focus();
  await page.keyboard.press(":");
  const cmdInput = vimWin.locator(".wm-mode--cmd input");
  await cmdInput.fill("w");
  await cmdInput.press("Enter");
  await expect(vimWin).toContainText("written");

  /* Reload config via Shift+C */
  await page.locator('[data-wm-window="home-files"]').focus();
  await page.keyboard.press("Shift+C");
  const innerGap = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--gaps-inner").trim());
  expect(innerGap).toBe("28px");
});

test("Arch zsh pipes, pacman -Q, journalctl, systemctl status, sudo, htop F-keys, ranger, rofi, dunst bell, and calendar popover work", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);

  const term = page.locator('[data-wm-window="home-terminal"]');
  await runShell(page, "ls | grep projects");
  await expect(term).toContainText("projects/");
  await runShell(page, "pacman -Q | grep i3");
  await expect(term).toContainText("i3-wm");
  await runShell(page, "pacman -Q | head -n 3 | wc -l");
  await expect(term).toContainText("3");
  await runShell(page, "systemctl status");
  await expect(term).toContainText("archlinux");
  await runShell(page, "sudo pacman -Syu");
  await expect(term).toContainText("root");

  /* Interactive htop F4 filter / F5 tree / F6 sort */
  await runLauncher(page, "exec htop");
  const htop = page.locator('[data-wm-window^="htop-"]');
  await expect(htop).toBeVisible();
  await htop.getByRole("button", { name: /F4 Filter/i }).click();
  await expect(htop.locator(".wm-htop-filter input")).toBeVisible();
  await htop.locator(".wm-htop-filter input").fill("home");
  await htop.getByRole("button", { name: /F5 Tree/i }).click();
  await htop.getByRole("button", { name: /F6 Sort/i }).click();
  await htop.focus();
  await page.keyboard.press("q");
  await expect(htop).toHaveCount(0);

  /* 3-column ranger TUI */
  await runLauncher(page, "exec ranger");
  const ranger = page.locator('[data-wm-window^="ranger-"]');
  await expect(ranger).toBeVisible();
  await expect(ranger.locator(".wm-ranger-col")).toHaveCount(3);
  await ranger.locator(".wm-ranger").focus();
  await page.keyboard.press("j");
  await page.keyboard.press("q");
  await expect(ranger).toHaveCount(0);

  /* Alt+Tab rofi window switcher */
  await page.locator('[data-wm-window="home-terminal"]').focus();
  await page.keyboard.press("Alt+Tab");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  /* Dunst bell popover + DND toggle + Ctrl+` history pop */
  await runShell(page, "notify-send bell-history-item");
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.locator(".wm-dunst-pop")).toBeVisible();
  await expect(page.locator(".wm-dunst-pop")).toContainText("bell-history-item");
  await page.locator(".wm-dunst-pop").getByRole("button", { name: "DND" }).click();
  await expect(page.locator(".wm-dunst-pop")).toContainText("(paused)");
  await page.locator(".wm-dunst-pop").getByRole("button", { name: "Resume" }).click();
  await page.keyboard.press("Escape");

  /* Clickable clock calendar popover */
  await page.getByRole("button", { name: "Your local time and calendar" }).click();
  const cal = page.locator(".wm-cal");
  await expect(cal).toBeVisible();
  await expect(cal.locator(".wm-cal-day.is-today")).toHaveCount(1);
  const initialMonth = await cal.locator(".wm-cal-head b").textContent();
  await cal.getByRole("button", { name: "Next month" }).click();
  await expect(cal.locator(".wm-cal-head b")).not.toHaveText(initialMonth);
  await page.keyboard.press("Escape");
});

test("OS-authentic user-select, J3ScrollArea-only scrolling, and 6:elsewhere terminal selection + non-obscuring J3CopyButton", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);

  /* OS-authentic selection check: chrome non-selectable, terminal selectable */
  const selectionRules = await page.evaluate(() => ({
    bar: getComputedStyle(document.querySelector(".wm-bar")).userSelect,
    title: getComputedStyle(document.querySelector('[data-wm-window="home-terminal"] .wm-title')).userSelect,
    term: getComputedStyle(document.querySelector('[data-wm-window="home-terminal"] .wm-term')).userSelect,
  }));
  expect(selectionRules.bar).toBe("none");
  expect(selectionRules.title).toBe("none");
  expect(selectionRules.term).toBe("text");

  /* Zero raw non-kit scrollable containers inside .wm */
  const rawScrollers = await page.evaluate(() =>
    [...document.querySelectorAll(".wm *")]
      .filter((el) => {
        if (
          el.classList.contains("j3-scroll-area-viewport") ||
          el.classList.contains("j3-scroll-area") ||
          el.classList.contains("j3-scroll") ||
          el.classList.contains("j3-ex-crumbs")
        ) return false;
        const cs = getComputedStyle(el);
        return (cs.overflowY === "auto" || cs.overflowY === "scroll") && !el.matches("input, textarea");
      })
      .map((el) => el.className),
  );
  expect(rawScrollers).toEqual([]);

  /* 6:elsewhere interactive terminal + text selection + compact non-obscuring J3CopyButton */
  await page.locator("body").press("6");
  await expect(page).toHaveURL(/#elsewhere$/);
  const elsewhere = page.locator('[data-wm-window="elsewhere-links"]');
  await expect(elsewhere).toBeVisible();
  await expect(elsewhere).toContainText("github");
  await runShell(page, "echo elsewhere-copy-check", "elsewhere-links");
  await expect(elsewhere).toContainText("elsewhere-copy-check");

  /* Select text inside 6:elsewhere terminal and verify compact J3CopyButton appears without covering terminal */
  await page.evaluate(() => {
    const win = document.querySelector('[data-wm-window="elsewhere-links"] .wm-term');
    const walker = document.createTreeWalker(win, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.textContent?.includes("elsewhere-copy-check")) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        document.dispatchEvent(new Event("selectionchange"));
        break;
      }
    }
  });
  const copyBtn = elsewhere.locator(".wm-term-copy");
  await expect(copyBtn).toBeVisible();
  const termBox = await elsewhere.locator(".wm-term").boundingBox();
  const copyBox = await copyBtn.boundingBox();
  expect(copyBox.width).toBeLessThan(termBox.width * 0.4);
  expect(copyBox.height).toBeLessThan(48);
});

test("J3FileBrowser New tab + location switch keeps active tab synced and preserves Tab 1 directory", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);

  const files = page.locator('[data-wm-window="home-files"]');
  const tabs = files.locator('[role="tab"]');
  await expect(tabs).toHaveCount(1);
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(0)).toContainText("j3w1");

  /* Create New tab and verify Tab 2 becomes active immediately */
  await files.getByRole("button", { name: "New tab" }).click();
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");

  /* Switch location in Tab 2 to Projects -> Tab 2 updates while Tab 1 stays on j3w1 */
  await files.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(tabs.nth(1)).toContainText("projects");
  await expect(tabs.nth(0)).toContainText("j3w1");
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");

  /* Switch back to Tab 1 -> shows j3w1 root folders again */
  await tabs.nth(0).click();
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await expect(files).toContainText("writing");
});

test("desktop single-line J3FileBrowser sidebar/filenames and phone 390x844 bottom-bar 44x44 touch targets with zero horizontal overflow", async ({ browser }) => {
  /* Desktop 1440x900 */
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await open(page);
    const desktopMetrics = await page.evaluate(() => {
      const overflowX = document.documentElement.scrollWidth - window.innerWidth;
      const sidebarWraps = [...document.querySelectorAll(".wm-explorer .j3-tree-option")]
        .filter((el) => el.getBoundingClientRect().height > 30)
        .map((el) => el.textContent?.trim());
      return { overflowX, sidebarWraps };
    });
    expect(desktopMetrics.overflowX).toBeLessThanOrEqual(0);
    expect(desktopMetrics.sidebarWraps).toEqual([]);
    await context.close();
  }

  /* Phone 390x844 */
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const page = await context.newPage();
    await open(page);
    const phoneMetrics = await page.evaluate(() => {
      const overflowX = document.documentElement.scrollWidth - window.innerWidth;
      const targets = [...document.querySelectorAll(".wm-bar--low :is(.wm-tray a, .wm-tray button, .wm-clock-btn)")]
        .map((el) => {
          const after = getComputedStyle(el, "::after");
          const w = Math.max(el.getBoundingClientRect().width, Number.parseFloat(after.width) || 0);
          const h = Math.max(el.getBoundingClientRect().height, Number.parseFloat(after.height) || 0);
          return { label: el.getAttribute("aria-label") || el.textContent?.trim(), w, h };
        });
      return { overflowX, targets };
    });
    expect(phoneMetrics.overflowX).toBeLessThanOrEqual(0);
    expect(phoneMetrics.targets.length).toBeGreaterThanOrEqual(3);
    for (const t of phoneMetrics.targets) {
      expect(t.w, `${t.label} width`).toBeGreaterThanOrEqual(44);
      expect(t.h, `${t.label} height`).toBeGreaterThanOrEqual(44);
    }

    /* Same-workspace entry routing on phone tabbed workspace switches to reader tab cleanly */
    await page.locator("body").press("2");
    await expect(page).toHaveURL(/#writing$/);
    await expect(page.locator('[data-wm-window="writing-index"]')).toBeVisible();
    await page.locator('[data-content-list="writing"] [data-slug="fixture-essay"]').click();
    await expect(page).toHaveURL(/#writing\/fixture-essay$/);
    await expect(page.locator('[data-wm-window="writing-reader"]')).toBeVisible();
    await context.close();
  }
});

test("restart on dynamic workspace resets cleanly to home, and j3w1ctl stays a single window", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);

  /* Switch to dynamic workspace 8 and press Shift+R -> resets cleanly to 1:home with 0 errors */
  await page.locator("body").press("8");
  await expect(page.locator('[data-workspace-link="ws8"]')).toBeVisible();
  await page.keyboard.press("Shift+R");
  await expect(page).toHaveURL(/#home$/);
  await expect(page.locator('[data-wm-window="home-terminal"]')).toBeVisible();
  expect(errors).toEqual([]);

  /* Spawning j3w1ctl twice focuses the single existing window rather than duplicating #j3w1ctl-root */
  await runLauncher(page, "exec j3w1ctl");
  await expect(page.locator('[data-wm-window^="j3w1ctl-"]')).toHaveCount(1);
  await runLauncher(page, "exec j3w1ctl");
  await expect(page.locator('[data-wm-window^="j3w1ctl-"]')).toHaveCount(1);
});

test("home terminal keeps single-line focus/* rows, flush frame, plain identity/prompt, and full 1440px status blocks without legacy CSS leaks", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await page.evaluate(() => document.fonts.ready);

  const metrics = await page.evaluate(() => {
    const term = document.querySelector('[data-wm-window="home-terminal"] .wm-term.terminal-buffer');
    const termStyle = getComputedStyle(term);
    const items = [...document.querySelectorAll('[data-wm-window="home-terminal"] .terminal-list li')].map((li) => {
      const spans = [...li.children];
      const r0 = spans[0]?.getBoundingClientRect();
      const r1 = spans[1]?.getBoundingClientRect();
      return {
        text: li.textContent?.trim(),
        height: li.getBoundingClientRect().height,
        topDelta: r0 && r1 ? Math.abs(r0.top - r1.top) : 999,
      };
    });
    const identity = document.querySelector('[data-wm-window="home-terminal"] .identity-output');
    const idStyle = getComputedStyle(identity);
    const promptPath = document.querySelector('[data-wm-window="home-terminal"] .shell-prompt.agnoster .prompt-path');
    const pathStyle = getComputedStyle(promptPath);
    const visibleBlocks = [...document.querySelectorAll("#i3status .i3block")]
      .filter((el) => el.offsetParent)
      .map((el) => el.dataset.block);
    return {
      termPadTop: termStyle.paddingTop,
      termPadLeft: termStyle.paddingLeft,
      items,
      idBorderLeft: idStyle.borderLeftWidth,
      idPadLeft: idStyle.paddingLeft,
      pathBg: pathStyle.backgroundColor,
      pathPadLeft: pathStyle.paddingLeft,
      visibleBlocks,
    };
  });

  expect(metrics.termPadTop).toBe("0px");
  expect(metrics.termPadLeft).toBe("0px");
  expect(metrics.items.length).toBeGreaterThanOrEqual(3);
  for (const item of metrics.items) {
    expect(item.height, `${item.text} height`).toBeLessThanOrEqual(24);
    expect(item.topDelta, `${item.text} baseline alignment`).toBeLessThanOrEqual(2);
  }
  expect(metrics.idBorderLeft).toBe("0px");
  expect(metrics.idPadLeft).toBe("0px");
  expect(metrics.pathBg).toBe("rgba(0, 0, 0, 0)");
  expect(metrics.pathPadLeft).toBe("0px");
  expect(metrics.visibleBlocks).toContain("res");
  expect(metrics.visibleBlocks).toContain("up");

  /* Workspace 5 (books) sidebar sits side-by-side in 2 grid columns; Workspace 3 (projects) names are not clipped to 28px */
  await page.locator("body").press("5");
  await expect(page).toHaveURL(/#books$/);
  await expect(page.locator('[data-wm-window="books-library"] .wm-files-body')).toBeVisible();
  const booksCols = await page.evaluate(() =>
    getComputedStyle(document.querySelector('[data-wm-window="books-library"] .wm-files-body')).gridTemplateColumns.split(" ").length,
  );
  expect(booksCols).toBe(2);

  await page.locator("body").press("3");
  await expect(page).toHaveURL(/#projects$/);
  await expect(page.locator('[data-wm-window="projects-table"] .project-selector').first()).toBeVisible();
  const maxProjWidth = await page.evaluate(() =>
    Math.max(0, ...[...document.querySelectorAll('[data-wm-window="projects-table"] .project-selector')].map((el) => el.getBoundingClientRect().width)),
  );
  expect(maxProjWidth).toBeGreaterThan(40);

  /* dmenu opens as a centered modal palette (not a full-width horizontal strip), and help dialog renders exactly one close button */
  await page.locator("body").press("/");
  const launcherBox = await page.locator("#command-launcher").boundingBox();
  expect(launcherBox.width).toBeLessThan(700);
  expect(launcherBox.height).toBeGreaterThan(200);
  await page.keyboard.press("Escape");

  await page.locator("body").press("?");
  await expect(page.locator("#keyboard-help")).toBeVisible();
  expect(await page.locator('#keyboard-help button[aria-label*="Close"]').count()).toBe(1);
  await page.keyboard.press("Escape");

  /* Tabbed workspace 7:about uses compact left-aligned underlined tabs (not 50/50 maroon blocks) */
  await page.locator("body").press("7");
  await expect(page).toHaveURL(/#about$/);
  const tabMetrics = await page.evaluate(() => {
    const tab = document.querySelector('[data-wm-layer="about"] .wm-tabbar [role="tab"][aria-selected="true"]');
    const cs = getComputedStyle(tab);
    return { width: tab.getBoundingClientRect().width, bg: cs.backgroundColor, borderBottom: cs.borderBottomWidth };
  });
  expect(tabMetrics.width).toBeLessThan(300);
  expect(tabMetrics.bg).toBe("rgba(0, 0, 0, 0)");
  expect(tabMetrics.borderBottom).toBe("2px");
});

test("phone 390x844 bottom-bar controls have unobstructed >= 44x44 touch areas when hit-tested near edges", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    const page = await context.newPage();
    await open(page);

    const report = await page.evaluate(() => {
      const controls = [...document.querySelectorAll(".wm-bar--low a, .wm-bar--low button")].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      const rects = controls.map((el) => {
        const r = el.getBoundingClientRect();
        const label = el.getAttribute("aria-label") || el.textContent?.trim() || el.tagName;
        const points = [
          ["top-left", r.left + 1, r.top + 1],
          ["top-mid", (r.left + r.right) / 2, r.top + 1],
          ["top-right", r.right - 1, r.top + 1],
          ["mid-left", r.left + 1, (r.top + r.bottom) / 2],
          ["center", (r.left + r.right) / 2, (r.top + r.bottom) / 2],
          ["mid-right", r.right - 1, (r.top + r.bottom) / 2],
          ["bot-left", r.left + 1, r.bottom - 1],
          ["bot-mid", (r.left + r.right) / 2, r.bottom - 1],
          ["bot-right", r.right - 1, r.bottom - 1],
        ];
        const misses = [];
        for (const [name, x, y] of points) {
          const hit = document.elementFromPoint(x, y);
          if (!hit || !el.contains(hit)) {
            misses.push({
              point: name,
              x: Number(x.toFixed(1)),
              y: Number(y.toFixed(1)),
              hit: hit ? `${hit.tagName.toLowerCase()}${hit.getAttribute("aria-label") ? `[aria-label="${hit.getAttribute("aria-label")}"]` : hit.className ? `.${String(hit.className).trim().replace(/\s+/g, ".")}` : ""}` : "null",
            });
          }
        }
        return {
          label,
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
          misses,
        };
      });

      const overlaps = [];
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          const a = rects[i];
          const b = rects[j];
          const dx = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const dy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (dx > 0.5 && dy > 0.5) {
            overlaps.push({ a: a.label, b: b.label, dx: Number(dx.toFixed(1)), dy: Number(dy.toFixed(1)) });
          }
        }
      }

      return {
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
        rects,
        overlaps,
      };
    });

    expect(report.overflowX).toBeLessThanOrEqual(0);
    expect(report.rects.length).toBeGreaterThanOrEqual(4);
    expect(report.overlaps).toEqual([]);
    for (const r of report.rects) {
      expect(r.width, `${r.label} width`).toBeGreaterThanOrEqual(44);
      expect(r.height, `${r.label} height`).toBeGreaterThanOrEqual(44);
      expect(r.left, `${r.label} left`).toBeGreaterThanOrEqual(0);
      expect(r.top, `${r.label} top`).toBeGreaterThanOrEqual(0);
      expect(r.right, `${r.label} right`).toBeLessThanOrEqual(report.viewportW + 0.5);
      expect(r.bottom, `${r.label} bottom`).toBeLessThanOrEqual(report.viewportH + 0.5);
      expect(r.misses, `${r.label} edge hit-test misses`).toEqual([]);
    }
  } finally {
    await context.close();
  }
});

test("text contrast meets >= 4.5:1 across all workspaces on desktop and phone", async ({ browser }) => {
  const workspaces = ["home", "writing", "projects", "photography", "books", "elsewhere", "about"];

  const measureContrast = async (page, workspace) =>
    page.evaluate((ws) => {
      const parseColor = (str) => {
        if (!str) return null;
        const m = str.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/i);
        if (!m) return null;
        return {
          r: Number(m[1]),
          g: Number(m[2]),
          b: Number(m[3]),
          a: m[4] === undefined ? 1 : Number(m[4]),
        };
      };
      const blend = (fg, bg) => {
        const a = fg.a + bg.a * (1 - fg.a);
        if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
        return {
          r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
          g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
          b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
          a,
        };
      };
      const srgb = (c) => {
        const v = c / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      const luminance = ({ r, g, b }) => 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
      const ratioOf = (fg, bg) => {
        const l1 = luminance(fg);
        const l2 = luminance(bg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };
      const fmt = ({ r, g, b }) => `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
      const describe = (el) => {
        const id = el.id ? `#${el.id}` : "";
        const cls = typeof el.className === "string" && el.className.trim()
          ? `.${el.className.trim().split(/\s+/).slice(0, 3).join(".")}`
          : "";
        return `${el.tagName.toLowerCase()}${id}${cls}`;
      };
      const isClippedOut = (rect, el) => {
        if (rect.width < 1 || rect.height < 1) return true;
        if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= window.innerWidth || rect.top >= window.innerHeight) {
          return true;
        }
        for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
          const cs = getComputedStyle(p);
          if (/hidden|clip|scroll|auto/.test(`${cs.overflowX} ${cs.overflowY}`)) {
            const pr = p.getBoundingClientRect();
            if (rect.right <= pr.left + 0.5 || rect.left >= pr.right - 0.5 || rect.bottom <= pr.top + 0.5 || rect.top >= pr.bottom - 0.5) {
              return true;
            }
          }
        }
        return false;
      };

      const wall = document.querySelector(".wallpaper");
      const baseBg = (wall && parseColor(getComputedStyle(wall).backgroundColor)) || { r: 0, g: 0, b: 0, a: 1 };
      const root = document.querySelector(".wm") || document.body;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const checked = new Set();
      let measured = 0;
      const failures = [];
      let minRatio = Infinity;

      let node;
      while ((node = walker.nextNode())) {
        const text = node.textContent?.trim();
        if (!text) continue;
        const el = node.parentElement;
        if (!el || checked.has(el)) continue;
        if (el.closest("[hidden], .wm-sr, .sr-only, [aria-hidden='true']")) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || Number.parseFloat(cs.opacity) === 0) continue;

        const range = document.createRange();
        range.selectNodeContents(node);
        const rect = range.getBoundingClientRect();
        if (isClippedOut(rect, el)) continue;

        checked.add(el);

        const chain = [];
        let effectiveOpacity = 1;
        for (let cur = el; cur && cur !== document.documentElement; cur = cur.parentElement) {
          const curCs = getComputedStyle(cur);
          effectiveOpacity *= Number.parseFloat(curCs.opacity) || 0;
          const bg = parseColor(curCs.backgroundColor);
          if (bg && bg.a > 0) chain.push(bg);
        }
        if (effectiveOpacity <= 0) continue;

        let bg = { ...baseBg, a: 1 };
        for (let i = chain.length - 1; i >= 0; i -= 1) {
          bg = blend(chain[i], bg);
        }

        const rawFg = parseColor(cs.color);
        if (!rawFg) continue;
        const fg = blend({ ...rawFg, a: rawFg.a * effectiveOpacity }, bg);
        const ratio = ratioOf(fg, bg);
        measured += 1;
        if (ratio < minRatio) minRatio = ratio;
        if (ratio < 4.5) {
          const disabled = Boolean(el.closest(":disabled, [aria-disabled='true']"));
          failures.push({
            workspace: ws,
            element: describe(el),
            text: text.slice(0, 48),
            fg: fmt(fg),
            bg: fmt(bg),
            ratio: Number(ratio.toFixed(2)),
            disabled,
          });
        }
      }

      return { measured, minRatio: Number(minRatio.toFixed(2)), failures };
    }, workspace);

  const documentedDisabled = new Set(["Authors", "Tags", "Published notes"]);

  for (const [label, viewport, hasTouch] of [
    ["desktop", { width: 1440, height: 900 }, false],
    ["phone", { width: 390, height: 844 }, true],
  ]) {
    const context = await browser.newContext({ viewport, hasTouch });
    try {
      const page = await context.newPage();
      await open(page);
      await page.evaluate(() => document.fonts.ready);

      let totalMeasured = 0;
      const activeFailures = [];
      const unexpectedDisabled = [];
      for (const ws of workspaces) {
        await open(page, `/#${ws}`);
        await expect(page.locator(`[data-workspace="${ws}"]`)).toBeVisible();
        const res = await measureContrast(page, ws);
        totalMeasured += res.measured;
        for (const item of res.failures) {
          if (item.disabled && item.workspace === "books" && documentedDisabled.has(item.text)) continue;
          if (item.disabled) unexpectedDisabled.push(item);
          else activeFailures.push(item);
        }
      }

      expect(totalMeasured, `${label} measured text elements`).toBeGreaterThan(20);
      expect(activeFailures, `${label} active text elements below 4.5:1 contrast`).toEqual([]);
      expect(unexpectedDisabled, `${label} undocumented disabled text elements below 4.5:1`).toEqual([]);
    } finally {
      await context.close();
    }
  }
});

test("terminal frame has no inner 1px border and hack-regular.woff2 preload emits no console warning", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    const preloadWarnings = [];
    page.on("console", (msg) => {
      if (msg.type() === "warning" && /preload.*hack-regular|hack-regular.*preload/i.test(msg.text())) {
        preloadWarnings.push(msg.text());
      }
    });
    await open(page);
    await page.evaluate(() => document.fonts.ready);
    /* Chromium fires unused-preload warnings ~3s after window load. */
    await page.waitForTimeout(3500);

    const borderWidths = await page.evaluate(() => {
      const term = document.querySelector('[data-wm-window="home-terminal"] .j3-terminal');
      const cs = getComputedStyle(term);
      return {
        top: cs.borderTopWidth,
        right: cs.borderRightWidth,
        bottom: cs.borderBottomWidth,
        left: cs.borderLeftWidth,
      };
    });

    expect(borderWidths).toEqual({ top: "0px", right: "0px", bottom: "0px", left: "0px" });
    expect(preloadWarnings).toEqual([]);
  } finally {
    await context.close();
  }
});

test("J3FileBrowser path renders parents in rose and only current folder near-white; J3SearchField clear icon is rose at rest", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await page.mouse.move(0, 0);

  const tokens = await page.evaluate(() => {
    const resolve = (expr) => {
      const probe = document.createElement("span");
      probe.style.color = expr;
      document.body.appendChild(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    };
    return {
      rose: resolve("var(--color-v5-text)"),
      heading: resolve("var(--color-v5-heading)"),
    };
  });
  expect(tokens.rose).not.toBe(tokens.heading);

  const readCrumbs = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[data-wm-window="home-files"] .j3-ex-crumb-btn')].map((btn) => ({
        text: btn.textContent?.trim(),
        current: btn.getAttribute("aria-current"),
        color: getComputedStyle(btn).color,
      })),
    );

  /* Initial home path: home (parent, rose) > j3w1 (current, near-white) */
  const homeCrumbs = await readCrumbs();
  expect(homeCrumbs).toEqual([
    { text: "home", current: null, color: tokens.rose },
    { text: "j3w1", current: "location", color: tokens.heading },
  ]);

  /* Deeper path: home > j3w1 > .config > i3 — all parents rose, only current near-white */
  const files = page.locator('[data-wm-window="home-files"]');
  await files.getByRole("button", { name: "i3 config", exact: true }).click();
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.mouse.move(0, 0);

  await expect(files.locator(".j3-ex-crumb-btn")).toHaveCount(4);
  const deepCrumbs = await readCrumbs();
  expect(deepCrumbs).toEqual([
    { text: "home", current: null, color: tokens.rose },
    { text: "j3w1", current: null, color: tokens.rose },
    { text: ".config", current: null, color: tokens.rose },
    { text: "i3", current: "location", color: tokens.heading },
  ]);

  /* Hovering a parent folder turns it near-white; moving away restores rose */
  const homeCrumb = files.locator(".j3-ex-crumb-btn").nth(0);
  await homeCrumb.hover();
  await expect
    .poll(() => homeCrumb.evaluate((el) => getComputedStyle(el).color))
    .toBe(tokens.heading);
  await page.mouse.move(0, 0);
  await expect
    .poll(() => homeCrumb.evaluate((el) => getComputedStyle(el).color))
    .toBe(tokens.rose);

  /* Pressing a parent folder turns it near-white without navigating when released outside */
  const parentBox = await files.locator(".j3-ex-crumb-btn").nth(1).boundingBox();
  await page.mouse.move(parentBox.x + parentBox.width / 2, parentBox.y + parentBox.height / 2);
  await page.mouse.down();
  await expect
    .poll(() => files.locator(".j3-ex-crumb-btn").nth(1).evaluate((el) => getComputedStyle(el).color))
    .toBe(tokens.heading);
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await expect
    .poll(() => files.locator(".j3-ex-crumb-btn").nth(1).evaluate((el) => getComputedStyle(el).color))
    .toBe(tokens.rose);

  /* J3SearchField clear button and its icon are rose at rest (nothing hovered) */
  await open(page, "/#projects");
  const searchInput = page.locator('.wm-find .j3-text-field-input');
  await expect(searchInput).toBeVisible();
  await searchInput.fill("j3w1");
  await searchInput.blur();
  await page.mouse.move(0, 0);

  const clearBtn = page.locator(".wm-find .j3-text-field-clear");
  await expect(clearBtn).toBeVisible();
  const clearColors = await clearBtn.evaluate((btn) => {
    const icon = btn.querySelector(".j3-search-field-glyph, svg");
    return {
      button: getComputedStyle(btn).color,
      icon: icon ? getComputedStyle(icon).color : null,
    };
  });
  expect(clearColors).toEqual({
    button: tokens.rose,
    icon: tokens.rose,
  });
});
