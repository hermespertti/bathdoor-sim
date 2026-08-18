// Gauntlet harness: drives bathdoor-sim in headless Chromium over CDP.
// Usage: node harness/measure.mjs '<json>'
// json: { scenarios: [{name, style, gapCm?, grilleOpen?, grilleOffCm?, fan, fanX?, fanY?}],
//         settle: steps, sample: steps, outdir: 'scratch/roundN' }
// Runs the REAL page (real solver), settles, samples measure() + field stats,
// screenshots each scenario, prints JSON to stdout.
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';

const PORT = 9223;
const PAGE = 'file:///home/lex/bathdoor-sim/index.html';
const spec = JSON.parse(process.argv[2]);
const settle = spec.settle ?? 1200;
const sample = spec.sample ?? 1200;
const outdir = spec.outdir ?? 'scratch/run';
fs.mkdirSync(outdir, { recursive: true });

const chrome = spawn('chromium', [
  '--headless=new', `--remote-debugging-port=${PORT}`, '--no-sandbox', '--disable-gpu',
  '--window-size=1400,900', '--hide-scrollbars', `--user-data-dir=/tmp/bs-prof-${process.pid}`,
], { stdio: ['ignore', 'ignore', 'pipe'] });
chrome.stderr.on('data', () => {});

async function jget(path) {
  const r = await fetch(`http://127.0.0.1:${PORT}${path}`);
  return r.json();
}
let up = false;
for (let i = 0; i < 40 && !up; i++) {
  try { await jget('/json/version'); up = true; } catch { await sleep(250); }
}
if (!up) { console.error('CHROME_NOT_UP'); chrome.kill('SIGKILL'); process.exit(2); }

let tab;
for (const m of ['PUT', 'GET']) {
  try { tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${PAGE}`, { method: m })).json(); break; } catch {}
}
if (!tab) { console.error('NO_TAB'); chrome.kill('SIGKILL'); process.exit(2); }

const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((res) => ws.addEventListener('open', res, { once: true }));
let mid = 0;
const pending = new Map();
const events = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  else if (msg.method) events.push(msg);
});
function send(method, params = {}) {
  return new Promise((res) => { const id = ++mid; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
}
async function ev(expr, awaitPromise = false) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise, returnByValue: true });
  if (r.result && r.result.exceptionDetails) throw new Error('EVAL: ' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails));
  return r.result?.result?.value;
}
await send('Runtime.enable');
await send('Page.enable');

let ready = false;
for (let i = 0; i < 60 && !ready; i++) { ready = (await ev('document.readyState')) === 'complete'; if (!ready) await sleep(250); }
if (!ready) { console.error('PAGE_NOT_READY'); chrome.kill('SIGKILL'); process.exit(2); }

await ev(`window.__run = (n) => { for (let i = 0; i < n; i++) step(); }; true`);

const results = [];
for (const sc of spec.scenarios) {
  const set = Object.assign({}, { style: 'undercut', gapCm: 12, grilleOpen: 0.45, grilleOffCm: 0, fan: 0.65, fanX: 0.06, fanY: 0.15, dyeOn: true, paused: false }, sc);
  if (typeof set.fan === 'number' && set.fan <= 1.5) set.fan = set.fan; // 0..1
  await ev(`Object.assign(cfg, ${JSON.stringify(set)}); rebuild(); resetFlow(); true`);
  await ev(`__run(${settle})`);
  const nSample = Math.ceil(sample / 240);
  const dps = [], qs = [];
  let field = null;
  for (let k = 0; k < nSample; k++) {
    await ev(`__run(240)`);
    const m = await ev('JSON.stringify(measure())');
    const j = JSON.parse(m);
    dps.push(j.dp); qs.push(j.Qm3h);
    const f = await ev(`(() => { let m = 0, nan = false; for (let i = 0; i < u.length; i++) { if (!isFinite(u[i]) || !isFinite(v[i])) { nan = true; break; } const a = Math.abs(u[i]) + Math.abs(v[i]); if (a > m) m = a; } return JSON.stringify({ maxSpeedCells: +m.toFixed(1), nan }); })()`);
    field = JSON.parse(f);
  }
  const tail = dps.slice(-4);
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${outdir}/${sc.name}.png`, Buffer.from(shot.result.data, 'base64'));
  results.push({
    name: sc.name, cfg: sc,
    dp: tail.length ? +mean(tail).toFixed(1) : null,
    Qm3h: +mean(qs).toFixed(0),
    Acm2: +((await ev('JSON.stringify(measure())')) ? JSON.parse((await ev('JSON.stringify(measure())'))).Acm2 : 0).toFixed(0),
    field, errs: await ev(`window.__errs.slice(-5).join(' | ') || ''`),
  });
}
chrome.kill('SIGKILL');
console.log(JSON.stringify({ ok: true, results }, null, 1));
process.exit(0);
