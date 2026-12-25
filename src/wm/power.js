/* Lazy-loaded power transition sequences (reboot, shutdown, suspend, hibernate).
   Kept in a separate async chunk so first paint pays zero power-log cost and
   failed loads surface a clean error toast without breaking the desktop. */
import { RESUME_LOG, SHUTDOWN_LOG } from "../../assets/js/wm/console.js";

export const POWER_ACTIONS = new Set(["reboot", "shutdown", "suspend", "hibernate"]);

export const getPowerPlan = (action) => {
  if (!POWER_ACTIONS.has(action)) return null;
  if (action === "reboot") {
    return { kind: "reboot", endSession: true, lock: false, lines: SHUTDOWN_LOG("reboot") };
  }
  if (action === "shutdown") {
    return { kind: "shutdown", endSession: true, lock: false, lines: SHUTDOWN_LOG("poweroff") };
  }
  if (action === "suspend") {
    return { kind: "suspend", endSession: false, lock: true, lines: [] };
  }
  return { kind: "hibernate", endSession: false, lock: true, lines: [], resumeLines: RESUME_LOG };
};
