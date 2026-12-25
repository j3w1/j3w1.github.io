<script setup>
/* man i3: first steps, privacy, accessibility — rendered in a Vim buffer. */
import { J3Button, J3Kbd, J3Link } from "@j3w1/ui";
import { ui } from "../wm.js";
import Vim from "./Vim.vue";
</script>
<template>
  <Vim plain mode="man" name="i3(1), q to close" type="line 1" pos="Top">
    <h2>First steps</h2>
    <ul>
      <li>Press <J3Kbd>/</J3Kbd> and run <code>exec neofetch</code>. Every command is there, without shortcuts.</li>
      <li>In the terminal type <code>ls</code>, then <code>cd projects</code>, then <code>cat pod</code>.</li>
      <li>Press <J3Kbd>W</J3Kbd> to put windows in tabs, <J3Kbd>E</J3Kbd> to tile them again.</li>
      <li>Drag a title to move a window, drag a gap to resize.</li>
      <li><J3Kbd>Q</J3Kbd> closes a window, <J3Kbd>Shift</J3Kbd> <J3Kbd>R</J3Kbd> puts everything back. Nothing can be broken for good: reloading restores the desktop.</li>
    </ul>
    <p><J3Button @click="ui.help = true">Show every key</J3Button> &nbsp; <J3Link href="/wiki/">Full guide</J3Link></p>
    <h2>Privacy</h2>
    <p>Every value in the bar is read from your own browser and never leaves this page.</p>
    <h2>Accessibility</h2>
    <p>Keys pause while you type in a field; Alt with a letter still works there. The focus is never trapped outside an open dialog, and every window can be reached with Tab alone.</p>
  </Vim>
</template>
