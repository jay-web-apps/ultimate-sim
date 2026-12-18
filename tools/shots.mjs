// Headless Chrome: run a list of scenes against the page and screenshot the field.
// usage: node tools/shots.mjs <url> <outdir> <scenes.json>   (MOBILE=1 for a 390x844 phone)
// Uses the local Chrome install; outdir gets a throwaway Chrome profile, so use a scratch folder.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const [url, outdir, scenesFile] = process.argv.slice(2);
const scenes = JSON.parse(readFileSync(scenesFile, 'utf8'));
const port = 9333 + Math.floor(Math.random() * 500);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${outdir}/profile-${port}`, '--window-size=1500,1000', '--force-device-scale-factor=2', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const waits = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') console.log('EXC', JSON.stringify(m.params.exceptionDetails).slice(0, 400)); if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log('CONSOLE', JSON.stringify(m.params.args).slice(0, 300)); };
const send = (method, params = {}) => new Promise((r) => { waits.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description; };
await send('Runtime.enable'); await send('Page.enable');
if (process.env.MOBILE) {
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setEmitTouchEventsForMouse', { enabled: true });
}
await send('Page.navigate', { url }); await sleep(2500);
for (const sc of scenes) {
  if (sc.js) { const v = await ev(sc.js); if (v !== undefined) console.log(sc.name, 'js ->', typeof v === 'string' ? v.slice(0, 300) : v); }
  await sleep(sc.wait || 0);
  if (sc.shot) {
    const clip = sc.clip || (process.env.MOBILE ? { x: 0, y: 0, width: 390, height: 844 } : { x: 0, y: 0, width: 1500, height: 1000 });
    const r = await send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: sc.scale || 1 } });
    writeFileSync(`${outdir}/${sc.name}.png`, Buffer.from(r.result.data, 'base64'));
    console.log('shot', sc.name);
  }
}
ws.close(); chrome.kill();
