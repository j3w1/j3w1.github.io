import { h } from "vue";

const icon = (d) => () =>
  h(
    "svg",
    {
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.8,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    },
    h("path", { d }),
  );

export const ICONS = {
  cpu: icon("M7 7h10v10H7z M10 7V3 M14 7V3 M10 21v-4 M14 21v-4 M7 10H3 M7 14H3 M21 10h-4 M21 14h-4"),
  memory: icon("M3 7h18v9H3z M7 16v3 M12 16v3 M17 16v3 M8 10v3 M12 10v3 M16 10v3"),
  battery: icon("M3 8h15v8H3z M21 11v2 M6 11v2 M9 11v2"),
  power: icon("M12 3v8 M7 6.5a8 8 0 1 0 10 0"),
  bell: icon("M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.94 1.94 0 0 0 3.4 0"),
  bellOff: icon("M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5 M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7 M10.3 21a1.94 1.94 0 0 0 3.4 0 M2 2l20 20"),
};
