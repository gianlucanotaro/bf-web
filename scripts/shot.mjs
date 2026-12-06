// Drive headless Chrome over the DevTools protocol: open a URL, run steps, save screenshots.
// usage: node scripts/shot.mjs URL OUTDIR step...
//   steps:  wait:<ms>   click:<x>,<y> (logical 320x568 stage coords)   type:<text>   shot:<name>
// No dependencies (Node 22 has WebSocket). Uses a throwaway Chrome profile.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [url, outDir, ...steps] = process.argv.slice(2);
if (!url || !outDir) { console.error('usage: shot.mjs URL OUTDIR step...'); process.exit(2); }
mkdirSync(outDir, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'bfshot-'));
const W = 390, H = 844; // phone-sized viewport
const chrome = spawn(CHROME, ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0',
  `--window-size=${W},${H}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((res, rej) => {
  let buf = '';
  chrome.stderr.on('data', (d) => { buf += d; const m = buf.match(/ws:\/\/[^\s]+/); if (m) res(m[0]); });
  setTimeout(() => rej(new Error('chrome did not start')), 15000);
});
const browser = new WebSocket(wsUrl);
await new Promise((r) => browser.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map(); const logs = [];
browser.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(`[${m.params.type}] ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
  if (m.method === 'Runtime.exceptionThrown') logs.push(`[exception] ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
});
const send = (method, params = {}, sessionId) => new Promise((res) => {
  const i = ++id; pending.set(i, res); browser.send(JSON.stringify({ id: i, method, params, sessionId }));
});
const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
const s = (m, p) => send(m, p, sessionId);
await s('Runtime.enable'); await s('Page.enable');
await s('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
await s('Page.navigate', { url });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(1500);
// Map logical stage coords to page coords using the stage's bounding box.
const toPage = async (x, y) => {
  const r = await s('Runtime.evaluate', { expression: `JSON.stringify({...document.getElementById('stage').getBoundingClientRect().toJSON(), H: parseFloat(document.getElementById('stage').style.height)})`, returnByValue: true });
  const b = JSON.parse(r.result.result.value);
  return [b.left + (x / 320) * b.width, b.top + (y / (b.H || 568)) * b.height];
};
for (const step of steps) {
  const [kind, arg = ''] = step.split(/:(.*)/s);
  if (kind === 'wait') await sleep(Number(arg));
  else if (kind === 'click') {
    const [px, py] = await toPage(...arg.split(',').map(Number));
    for (const type of ['mousePressed', 'mouseReleased']) await s('Input.dispatchMouseEvent', { type, x: px, y: py, button: 'left', clickCount: 1 });
  } else if (kind === 'type') await s('Input.insertText', { text: arg });
  else if (kind === 'shot') {
    const r = await s('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(outDir, `${arg}.png`), Buffer.from(r.result.data, 'base64'));
    console.log(`saved ${join(outDir, arg)}.png`);
  }
}
console.log(logs.join('\n'));
browser.close();
const exited = new Promise((r) => chrome.once('exit', r));
chrome.kill();
await Promise.race([exited, sleep(3000)]);
try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp profile; ignore */ }
