// Renders PWA PNG icons from the SVG source using Playwright's Chromium.
// Run once after changing the icon: node scripts/gen-icons.mjs
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";

const svg = readFileSync(new URL("../public/icons/icon.svg", import.meta.url), "utf8");
const out = (n) => new URL(`../public/icons/${n}`, import.meta.url).pathname;
const browser = await chromium.launch();
const page = await browser.newPage();

async function render(size, file, { maskable = false } = {}) {
  await page.setViewportSize({ width: size, height: size });
  // Maskable icons need a full-bleed background with the glyph inside the 80% safe zone.
  const inner = maskable
    ? `<div style="width:${size}px;height:${size}px;background:#1c1c1a;display:grid;place-items:center"><div style="width:${size * 0.72}px;height:${size * 0.72}px">${svg.replace('rx="112"', 'rx="0"')}</div></div>`
    : svg;
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:100%;height:100%;display:block}</style>${inner}`);
  await page.screenshot({ path: out(file), omitBackground: !maskable, clip: { x: 0, y: 0, width: size, height: size } });
}

await render(192, "icon-192.png");
await render(512, "icon-512.png");
await render(512, "icon-maskable-512.png", { maskable: true });
// Apple touch icons are masked by iOS; render full-bleed.
await render(180, "apple-touch-icon.png", { maskable: true });
await browser.close();
console.log("icons written");
