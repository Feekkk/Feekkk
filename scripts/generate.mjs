// Draws the profile panels as self-contained animated SVGs in assets/.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { fetchData } from './data.mjs';
import { wordColumns } from './pixels.mjs';

const root = new URL('../', import.meta.url);
const readJson = async (p) => JSON.parse(await readFile(new URL(p, root), 'utf8'));
const config = await readJson('config.json');
const icons = await readJson('scripts/static/icons.json');
const fonts = await readJson('scripts/static/fonts.json');

const W = 860;
const PAD = 32;
const GAP = 8; // empty strip under each panel, so stacked panels do not touch
const C = {
  bg: '#0c0909', edge: '#2a1816', off: '#1e1312', red: '#ff3b2a', hot: '#ff8d7a',
  text: '#f6ecea', muted: '#ab9490', best: '#b476ff',
  levels: ['#1e1312', '#5f1a15', '#a0271d', '#e0352a', '#ff7461'],
};
const CHAR = 0.47; // average glyph width of the text font, in em

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clip = (s, width, size) => {
  const max = Math.floor(width / (size * CHAR));
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
};
const n = (v) => +v.toFixed(2);
const day = (iso, opts) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', ...opts });
const longDay = (iso) => day(iso, { day: 'numeric', month: 'short', year: 'numeric' });
const plural = (v, word) => `${v} ${word}${v === 1 ? '' : 's'}`;
const text = (x, y, size, str, { fill = C.text, bold = false, end = false } = {}) =>
  `<text x="${n(x)}" y="${n(y)}" font-size="${size}" fill="${fill}"${bold ? ' font-weight="700"' : ''}${end ? ' text-anchor="end"' : ''}>${esc(str)}</text>`;
const on = (delay) => ` class="on" style="animation-delay:${n(delay)}s"`;

function panel({ h, title, desc, body, css = '' }) {
  const face = [500, 700].map((w) =>
    `@font-face{font-family:S;font-weight:${w};src:url(data:font/woff2;base64,${fonts[w]}) format("woff2")}`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h + GAP}" width="${W}" height="${h + GAP}" font-weight="500" role="img" aria-labelledby="t d">
<title id="t">${esc(title)}</title><desc id="d">${esc(desc)}</desc>
<style>${face}
text{font-family:S,"Segoe UI",Helvetica,Arial,sans-serif;font-variant-numeric:tabular-nums}
.on{animation:on .28s steps(3) both}@keyframes on{from{opacity:0}}
${css}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>
<rect x=".5" y=".5" width="${W - 1}" height="${h - 1}" rx="14" fill="${C.bg}" stroke="${C.edge}"/>
${body}
</svg>
`;
}

// The avatar as a round LED screen: brighter areas get larger, hotter squares.
async function portrait(avatar, x0, y0, size, delay) {
  const N = 48;
  const cell = size / N;
  const px = await sharp(avatar).resize(N, N, { fit: 'cover' }).flatten({ background: '#fff' }).greyscale().raw().toBuffer();
  const ramp = ['#4a1511', '#8a2219', '#c93023', C.red, C.hot];
  let out = '';
  for (let y = 0; y < N; y++) {
    const paths = ramp.map(() => '');
    for (let x = 0; x < N; x++) {
      if (Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) > N / 2) continue;
      const v = Math.min(1, Math.max(0, (px[y * N + x] / 255 - 0.04) / 0.86)) ** 0.8;
      const s = cell * (0.3 + 0.56 * v);
      const o = (cell - s) / 2;
      paths[Math.min(4, Math.floor(v * 5))] += `M${n(x0 + x * cell + o)} ${n(y0 + y * cell + o)}h${n(s)}v${n(s)}h-${n(s)}z`;
    }
    out += `<g${on(delay + y * 0.022)}>${paths.map((d, i) => (d ? `<path fill="${ramp[i]}" d="${d}"/>` : '')).join('')}</g>\n`;
  }
  return out;
}

async function hero(data) {
  const h = 300;
  const x0 = 310;
  const width = W - PAD - x0;
  const out = 1.4; // the moment the start lights go out

  // Five start lights come on one by one, then go out together and the name lights up.
  let lights = '';
  for (let i = 0; i < 5; i++) {
    const cx = x0 + 12 + i * 36;
    lights += `<circle cx="${cx}" cy="50" r="12" fill="${C.off}" stroke="${C.edge}"/>`
      + `<circle cx="${cx}" cy="50" r="12" fill="${C.red}" class="lamp" style="animation-delay:${n(0.2 + i * 0.2)}s;animation-duration:${n(out - 0.2 - i * 0.2)}s"/>`;
  }

  const cols = wordColumns(config.boardName);
  const cell = Math.min(12, width / cols.length);
  const dot = cell * 0.8;
  const top = 92;
  const sq = (x, y) => `M${n(x0 + x * cell)} ${n(top + y * cell)}h${n(dot)}v${n(dot)}h-${n(dot)}z`;
  let unlit = '';
  let name = '';
  cols.forEach((rows, x) => {
    for (let y = 0; y < 7; y++) if (!rows.includes(y)) unlit += sq(x, y);
    if (rows.length) name += `<path fill="${C.red}" d="${rows.map((y) => sq(x, y)).join('')}"${on(out + x * 0.012)}/>`;
  });
  const below = top + 7 * cell;

  return panel({
    h,
    title: config.boardName,
    desc: `${config.role}. ${data.bio}. ${data.location}.`,
    css: '.lamp{opacity:0;animation:lamp 1s both}@keyframes lamp{0%,99%{opacity:1}to{opacity:0}}',
    body: `${await portrait(data.avatar, PAD, 27, 246, 0)}${lights}
<path fill="${C.off}" d="${unlit}"/>${name}
<g${on(out + 0.6)}>${text(x0, below + 38, 25, clip(config.role, width, 25), { bold: true })}
${text(x0, below + 69, 20, clip(data.bio, width, 20), { fill: C.muted })}
${text(W - PAD, 57, 20, data.location, { fill: C.muted, end: true })}</g>`,
  });
}

function summarise(days) {
  const active = days.filter((d) => d.count > 0);
  let longest = 0;
  let run = 0;
  for (const d of days) {
    run = d.count ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  // Today may still be empty, so a streak that reached yesterday is still running.
  let i = days.length - 1;
  if (i >= 0 && !days[i].count) i--;
  let current = 0;
  while (i >= 0 && days[i].count) { current++; i--; }
  const best = days.reduce((a, b) => (b.count > a.count ? b : a), days[0]);
  return { active: active.length, longest, current, best };
}

function year(data) {
  const { days, total } = data;
  const s = summarise(days);
  const first = new Date(days[0].date).getUTCDay();
  const weeks = Math.ceil((days.length + first) / 7);
  const pitch = (W - 2 * PAD + 3) / weeks;
  const size = pitch - 3;
  const top = 100;
  let grid = '';
  let months = '';
  let lastLabel = -9;
  for (let w = 0; w < weeks; w++) {
    let cells = '';
    for (let d = 0; d < 7; d++) {
      const item = days[w * 7 + d - first];
      if (!item) continue;
      const fill = item === s.best && item.count ? C.best : C.levels[item.level];
      cells += `<rect x="${n(PAD + w * pitch)}" y="${n(top + d * pitch)}" width="${n(size)}" height="${n(size)}" rx="1.5" fill="${fill}"/>`;
      if (item.date.endsWith('-01') && w - lastLabel > 2 && w < weeks - 2) {
        months += text(PAD + w * pitch, top - 10, 16, day(item.date, { month: 'short' }), { fill: C.muted });
        lastLabel = w;
      }
    }
    grid += `<g${on(0.1 + w * 0.022)}>${cells}</g>\n`;
  }
  const y = top + 7 * pitch + 44;
  const facts = [
    [plural(s.active, 'day'), 'with contributions'],
    [plural(s.longest, 'day'), 'longest streak'],
    [plural(s.current, 'day'), 'current streak'],
    [plural(s.best.count, 'contribution'), `best day, ${day(s.best.date, { day: 'numeric', month: 'short' })}`],
  ];
  const xs = [0, 200, 385, 570].map((x) => PAD + x);
  return panel({
    h: Math.round(y + 52),
    title: `${total} contributions in the last year`,
    desc: facts.map(([a, b]) => `${a} ${b}`).join('; '),
    body: `${text(PAD, 48, 25, `${total} contributions in the last year`, { bold: true })}
${months}${grid}
<g${on(1.3)}>${facts.map(([a, b], i) =>
    text(xs[i], y, 25, a, { bold: true, fill: i === 3 ? C.best : C.text }) + text(xs[i], y + 25, 18, b, { fill: C.muted })).join('\n')}</g>`,
  });
}

function languages(data) {
  const sum = {};
  for (const r of data.repos) for (const [k, v] of Object.entries(r.languages)) sum[k] = (sum[k] ?? 0) + v;
  const all = Object.values(sum).reduce((a, b) => a + b, 0) || 1;
  const rows = Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, v]) => [name, (v / all) * 100]);
  const x0 = PAD + 130;
  const count = 50; // one block is 2 percent
  const pitch = (W - PAD - 62 - x0) / count;
  const body = rows.map(([name, pct], i) => {
    const y = 78 + i * 36;
    const lit = Math.max(1, Math.round(pct / 2));
    const sq = (k) => `M${n(x0 + k * pitch)} ${y}h${n(pitch - 3)}v18h-${n(pitch - 3)}z`;
    let off = '';
    let bar = '';
    for (let k = 0; k < count; k++) {
      if (k >= lit) off += sq(k);
      else bar += `<path fill="${C.red}" d="${sq(k)}"${on(0.15 + i * 0.12 + k * 0.025)}/>`;
    }
    return `${text(PAD, y + 16, 20, name)}<path fill="${C.off}" d="${off}"/>${bar}${text(W - PAD, y + 16, 20, `${pct < 1 ? '<1' : Math.round(pct)}%`, { bold: true, end: true })}`;
  }).join('\n');
  return panel({
    h: 78 + rows.length * 36 + 14,
    title: 'Languages',
    desc: rows.map(([a, p]) => `${a} ${Math.round(p)}%`).join(', '),
    body: text(PAD, 48, 25, 'Languages in my public repos', { bold: true }) + body,
  });
}

function tools() {
  const per = 5;
  const colW = (W - 2 * PAD + 12) / per;
  const rows = Math.ceil(config.tools.length / per);
  const body = config.tools.map((name, i) => {
    const x = PAD + (i % per) * colW;
    const y = 74 + Math.floor(i / per) * 48;
    if (!icons[name]) throw new Error(`No icon for "${name}" in scripts/static/icons.json`);
    return `<g${on(0.1 + i * 0.045)}><path transform="translate(${n(x)} ${y})" fill="${C.red}" d="${icons[name]}"/>${text(x + 35, y + 19, 19, name)}</g>`;
  }).join('\n');
  return panel({
    h: 74 + rows * 48 + 4,
    title: 'Tools I work with',
    desc: config.tools.join(', '),
    body: text(PAD, 48, 25, 'Tools I work with', { bold: true }) + body,
  });
}

function project(data, item, i) {
  const repo = data.repos.find((r) => r.name.toLowerCase() === item.repo.toLowerCase());
  if (!repo) throw new Error(`${item.repo} is not a public repo of ${config.login}`);
  const h = 100;
  const blurb = item.text ?? repo.description;
  const pushed = `Updated ${longDay(repo.pushedAt)}`;
  // Pixel arrow showing that the row is a link.
  const arrow = ['11111', '00011', '00101', '01001', '10000'];
  let d = '';
  arrow.forEach((r, y) => [...r].forEach((c, x) => { if (c === '1') d += `M${W - PAD - 30 + x * 6} ${35 + y * 6}h4.8v4.8h-4.8z`; }));
  return panel({
    h,
    title: repo.name,
    desc: `${blurb}. ${repo.language}. ${pushed}.`,
    body: `<g${on(0.1 + i * 0.12)}>${text(PAD, 44, 26, clip(repo.name, 440, 26), { bold: true })}
${text(PAD, 74, 19, clip(blurb, 540, 19), { fill: C.muted })}
${text(W - PAD - 58, 44, 19, repo.language, { end: true })}
${text(W - PAD - 58, 74, 19, pushed, { fill: C.muted, end: true })}
<path fill="${C.red}" d="${d}"/></g>`,
  });
}

export async function build(data) {
  const files = {
    hero: await hero(data),
    year: year(data),
    languages: languages(data),
    tools: tools(),
  };
  config.projects.forEach((p, i) => { files[`project-${p.repo.toLowerCase()}`] = project(data, p, i); });
  await mkdir(new URL('assets/', root), { recursive: true });
  for (const [name, svg] of Object.entries(files)) await writeFile(new URL(`assets/${name}.svg`, root), svg);
  console.log(`Wrote ${Object.keys(files).length} panels, ${data.total} contributions`);
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  await build(await fetchData(config.login, process.env.GITHUB_TOKEN));
}
