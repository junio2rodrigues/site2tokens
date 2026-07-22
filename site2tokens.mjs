#!/usr/bin/env node
// site2tokens — extrai primitivas de design (cores, fontes, spacing, radius,
// shadow) de uma página pública e gera tokens.json + tokens.css.
// Depende só do Playwright (sem pacotes de terceiros de baixa reputação).
//
// Uso:
//   npx playwright install chromium         (uma vez)
//   site2tokens <url> [--dark] [--mobile] [--out <dir>]
//   site2tokens --self-check                (roda os asserts, sem browser)

import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

// ---------- coletor injetado na página (roda no browser, não no Node) ----------
// Percorre elementos visíveis e conta a frequência de cada valor de estilo.
function collectInPage() {
  const freq = (m, k) => { if (k) m.set(k, (m.get(k) || 0) + 1); };
  const colors = new Map(), bgs = new Map(), fonts = new Map();
  const spacing = new Map(), radii = new Map(), shadows = new Map();
  const els = document.querySelectorAll("body *");
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue; // ignora invisíveis
    const s = getComputedStyle(el);
    freq(colors, s.color);
    if (s.backgroundColor && s.backgroundColor !== "rgba(0, 0, 0, 0)") freq(bgs, s.backgroundColor);
    freq(fonts, s.fontFamily);
    for (const p of ["paddingTop", "paddingLeft", "marginTop", "gap"]) {
      const v = s[p]; if (v && v !== "0px" && v.endsWith("px")) freq(spacing, v);
    }
    if (s.borderTopLeftRadius && s.borderTopLeftRadius !== "0px") freq(radii, s.borderTopLeftRadius);
    if (s.boxShadow && s.boxShadow !== "none") freq(shadows, s.boxShadow);
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  return {
    url: location.href,
    colors: top(colors, 8),
    backgrounds: top(bgs, 6),
    fonts: top(fonts, 4),
    spacing: top(spacing, 8),
    radii: top(radii, 6),
    shadows: top(shadows, 5),
  };
}

// ---------- transformação pura (roda no Node — testável sem browser) ----------
function parseRgb(s) {
  const m = /rgba?\(([^)]+)\)/.exec(s || "");
  if (!m) return null;
  const [r, g, b, a] = m[1].split(",").map((x) => parseFloat(x));
  return { r, g, b, a: a === undefined ? 1 : a };
}
// Saturação (0 = neutro: cinza/preto/branco; ~1 = cor de marca vívida).
// Transparente (a<0.5) não conta como cor de marca.
function vividness(str) {
  const c = parseRgb(str);
  if (!c || c.a < 0.5) return -1;
  const max = Math.max(c.r, c.g, c.b), min = Math.min(c.r, c.g, c.b);
  return max === 0 ? 0 : (max - min) / max;
}

export function toTokens(raw) {
  const num = (px) => parseFloat(px) || 0;
  // cores por frequência (texto primeiro, depois fundos), sem duplicar
  const seen = new Set();
  const ordered = [...raw.colors, ...raw.backgrounds].filter((c) => c && !seen.has(c) && seen.add(c));
  const vivid = ordered.filter((c) => vividness(c) > 0.25); // cores de marca
  return {
    source: { url: raw.url, extractor: "site2tokens" },
    colors: {
      foreground: raw.colors[0],
      background: raw.backgrounds[0],
      primary: vivid[0],
      secondary: vivid[1],
      accent: vivid[2] || vivid[0],
      palette: [...new Set([...raw.colors, ...raw.backgrounds])],
    },
    typography: {
      bodyFont: raw.fonts[0],
      headingFont: raw.fonts[1] || raw.fonts[0],
    },
    spacing: { scale: [...new Set(raw.spacing)].sort((a, b) => num(a) - num(b)) },
    radius: { scale: [...new Set(raw.radii)].sort((a, b) => num(a) - num(b)) },
    shadows: { scale: raw.shadows },
  };
}

export function toCss(t) {
  const lines = [":root {"];
  const push = (k, v) => { if (v) lines.push(`  ${k}: ${v};`); };
  push("--color-foreground", t.colors.foreground);
  push("--color-background", t.colors.background);
  push("--color-primary", t.colors.primary);
  push("--color-secondary", t.colors.secondary);
  push("--color-accent", t.colors.accent);
  push("--font-body", t.typography.bodyFont);
  push("--font-heading", t.typography.headingFont);
  t.spacing.scale.forEach((v, i) => push(`--space-${i + 1}`, v));
  t.radius.scale.forEach((v, i) => push(`--radius-${i + 1}`, v));
  t.shadows.scale.forEach((v, i) => push(`--shadow-${i + 1}`, v));
  lines.push("}");
  return lines.join("\n") + "\n";
}

// ---------- self-check (check runnable da lógica pura) ----------
async function selfCheck() {
  const assert = (c, m) => { if (!c) throw new Error("FALHOU: " + m); };
  const raw = {
    url: "https://x.test",
    colors: ["rgb(20, 20, 20)", "rgb(0, 100, 200)"],
    backgrounds: ["rgb(255, 255, 255)"],
    fonts: ["Inter, sans-serif", "Georgia, serif"],
    spacing: ["16px", "8px", "24px"],
    radii: ["8px", "4px"],
    shadows: ["0 1px 2px rgba(0,0,0,.1)"],
  };
  const t = toTokens(raw);
  assert(t.colors.foreground === "rgb(20, 20, 20)", "foreground = cor mais frequente");
  assert(t.colors.background === "rgb(255, 255, 255)", "background = bg mais frequente");
  assert(t.colors.primary === "rgb(0, 100, 200)", "primary = cor vívida (ignora neutros)");
  assert(vividness("rgb(255, 255, 255)") === 0, "branco é neutro (sat 0)");
  assert(vividness("rgba(20, 20, 200, 0.2)") === -1, "transparente não é cor de marca");
  assert(t.spacing.scale.join() === "8px,16px,24px", "spacing ordenado numericamente");
  assert(t.radius.scale[0] === "4px", "radius ordenado");
  const css = toCss(t);
  assert(css.includes("--color-foreground: rgb(20, 20, 20);"), "css tem foreground");
  assert(css.includes("--space-1: 8px;"), "css tem menor spacing primeiro");
  console.log("OK — self-check passou.");
}

// ---------- main ----------
function parseArgs(argv) {
  const a = { url: null, dark: false, mobile: false, out: "design-system" };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === "--dark") a.dark = true;
    else if (v === "--mobile") a.mobile = true;
    else if (v === "--out") a.out = argv[++i];
    else if (!v.startsWith("--")) a.url = v;
  }
  return a;
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("--self-check")) return selfCheck();

  const opts = parseArgs(argv);
  if (!opts.url) {
    console.error("Uso: site2tokens <url> [--dark] [--mobile] [--out <dir>]");
    process.exit(1);
  }
  const u = new URL(opts.url); // valida (lança se inválida)
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("URL precisa ser http(s)");

  const { chromium } = await import("playwright"); // só carrega quando for raspar
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({
      colorScheme: opts.dark ? "dark" : "light",
      viewport: opts.mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    });
    const page = await ctx.newPage();
    await page.goto(opts.url, { waitUntil: "networkidle", timeout: 45000 });
    const raw = await page.evaluate(collectInPage);
    const tokens = toTokens(raw);

    await mkdir(opts.out, { recursive: true });
    await writeFile(join(opts.out, "tokens.json"), JSON.stringify(tokens, null, 2));
    await writeFile(join(opts.out, "tokens.css"), toCss(tokens));
    console.log(`OK — ${tokens.colors.palette.length} cores, fontes: ${raw.fonts.slice(0, 2).join(", ")}`);
    console.log(`Gerado: ${join(opts.out, "tokens.json")} e tokens.css`);
  } finally {
    await browser.close();
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
