/* Safe Vue 3.5 + @j3w1/ui 5.1.0 boot over the static HTML fallback.
   Mounts into #wm-root and reveals (html.wm-active + removing #wm-fallback)
   only after Vue mounts cleanly so a script failure never leaves a blank screen. */
import { createApp } from "vue";
import { vJ3Scroll, vJ3Selectable, vJ3Tooltip } from "@j3w1/ui";
import "@j3w1/ui/styles.css";
import "./style.css";
import { isSelfTest, supported } from "../assets/js/wm/session.js";
import App from "./App.vue";
import { handleSpawnError } from "./wm.js";

const html = document.documentElement;
const fail = () => {
  html.classList.remove("wm-active");
  html.dataset.wm = "off";
  delete html.dataset.boot;
};

if (!supported()) {
  fail();
} else {
  const root = document.getElementById("wm-root");
  if (!root) {
    fail();
  } else {
    try {
      /* Verify the static fallback workspace inventory before handing over. */
      document.querySelectorAll("[data-wm-layer]");
      const app = createApp(App);
      app.config.errorHandler = (_err, instance) => {
        let cur = instance?.$;
        while (cur) {
          if (cur.props?.win?.spawned) {
            const winId = cur.props.win.id;
            setTimeout(() => handleSpawnError(winId), 0);
            return;
          }
          cur = cur.parent;
        }
        setTimeout(() => handleSpawnError(), 0);
      };
      app.directive("j3-selectable", vJ3Selectable);
      app.directive("j3-scroll", vJ3Scroll);
      app.directive("j3-tooltip", vJ3Tooltip);
      app.mount(root);
      document.getElementById("wm-fallback")?.remove();
      html.classList.add("wm-active");
      html.dataset.wm = "on";
      if (isSelfTest()) {
        import("../assets/js/wm/selftest.js")
          .then(({ runSelfTest }) => runSelfTest())
          .catch(() => {});
      }
    } catch {
      root.replaceChildren();
      fail();
    }
  }
}
