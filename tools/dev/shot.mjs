// Headless screenshot of the running dev server (no npm dependency: Chrome's
// DevTools protocol over Node's WebSocket). Usage:
//   node tools/dev/shot.mjs [url] [out.png] [waitMs] [jsExpression] [postEvalMs]
// The expression runs in the page after waitMs; `window.__sp` exposes the
// terrain, weather, vessel, camera and scene for checks, e.g.
//   node tools/dev/shot.mjs "http://127.0.0.1:5174/?autopilot=on" port.png 9000 \
//     "__sp.vessel.position.set(-60,0,750); __sp.vessel.heading=0; 'moved'" 4500
// Needs Chrome at the path below (edit for another machine).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.argv[2] ?? 'http://127.0.0.1:5174/';
const out = process.argv[3] ?? 'shot.png';
const waitMs = Number(process.argv[4] ?? 9000);
const evalExpr = process.argv[5] ?? '';
const port = 9333;
const profile = mkdtempSync(join(tmpdir(), 'sp-chrome-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--window-size=1280,720', '--no-first-run', '--no-default-browser-check',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required', '--mute-audio', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); }
}
if (!targets) { console.error('chrome did not start'); chrome.kill(); process.exit(1); }
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params }));
});
const logs = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); return; }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(`[${m.params.type}] ` + m.params.args.map((a) => a.value ?? a.description ?? JSON.stringify(a)).join(' '));
  if (m.method === 'Runtime.exceptionThrown') logs.push('[exception] ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
  if (m.method === 'Log.entryAdded') logs.push(`[log:${m.params.entry.level}] ${m.params.entry.text} ${m.params.entry.url ?? ''}`);
};
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
await sleep(waitMs);
if (evalExpr) {
  const r = await send('Runtime.evaluate', { expression: evalExpr, awaitPromise: true, returnByValue: true });
  console.log('EVAL:', JSON.stringify(r.result.value ?? r.result.description));
  await sleep(Number(process.argv[6] ?? 1500));
}
const shot = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(out, Buffer.from(shot.data, 'base64'));
console.log('--- console ---'); for (const l of logs) console.log(l.slice(0, 1500));
console.log('--- saved', out);
ws.close(); chrome.kill();
process.exit(0);
