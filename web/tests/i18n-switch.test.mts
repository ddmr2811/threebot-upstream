import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MessageChannel } from 'node:worker_threads';
import { Window } from 'happy-dom';
import { buildOnce, domWindow } from './support.mts';

// The real App, the real i18n runtime and the real Spanish catalog; only HTTP is faked.
const channels = [];
globalThis.MessageChannel = class extends MessageChannel { constructor() { super(); channels.push(this); } };
const window = domWindow(new Window({ url: 'https://bot.example/', width: 390, height: 844, settings: { device: { prefersReducedMotion: 'reduce' } } }));
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'localStorage', 'location', 'history', 'requestAnimationFrame', 'cancelAnimationFrame', 'IntersectionObserver', 'ResizeObserver']) Object.defineProperty(globalThis, key, { configurable: true, value: window[key] });
globalThis.matchMedia = window.matchMedia.bind(window);
globalThis.getComputedStyle = window.getComputedStyle.bind(window); globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.EventSource = class { addEventListener() {} close() {} } as unknown as typeof EventSource;
const directory = await mkdtemp(join(tmpdir(), 'bot-i18n-switch-'));
const src = fileURLToPath(new URL('../src/', import.meta.url));
// gt-react's Node entry refuses its browser runtime, which is what the app runs on.
const gtBrowser = fileURLToPath(new URL('../node_modules/gt-react/dist/index.client.mjs', import.meta.url));
const bundle = await buildOnce({ configFile: false, logLevel: 'silent', define: { 'process.env.NODE_ENV': '"development"' }, ssr: { noExternal: true }, resolve: { alias: [{ find: /^gt-react$/, replacement: gtBrowser }] },
  plugins: [{ name: 'i18n-switch-test', resolveId: id => id.endsWith('virtual:i18n-switch') ? '\0i18n-switch' : undefined,
    load: id => id === '\0i18n-switch' ? `export { createElement as h, act } from 'react'; export { createRoot } from 'react-dom/client'; export { default as App } from ${JSON.stringify(`${src}App.tsx`)}; export { openDialog, useApp } from ${JSON.stringify(`${src}store.ts`)}; export { t3 } from ${JSON.stringify(`${src}lib/t3.ts`)}; export { startI18n, setLanguage } from ${JSON.stringify(`${src}i18n/runtime.ts`)};` : undefined }],
  build: { ssr: 'virtual:i18n-switch', write: false, rollupOptions: { output: { entryFileNames: 'entry.mjs', chunkFileNames: '[name]-[hash].mjs' } } } });
for (const output of bundle.output) { const file = join(directory, output.fileName); await mkdir(dirname(file), { recursive: true }); await writeFile(file, output.type === 'chunk' ? output.code : output.source); }
const app = await import(pathToFileURL(join(directory, 'entry.mjs')).href);
after(async () => { for (const channel of channels) { channel.port1.close(); channel.port2.close(); } await window.happyDOM.close(); await rm(directory, { recursive: true }); });
const settings = { userName: 'Sample', theme: 'light', accent: 'bot', timezone: 'UTC', sections: [], autoReview: true, rules: { alwaysAsk: [], allowWithoutAsking: [] } };
globalThis.fetch = (async (url) => {
  if (url === '/api/session') return Response.json({ authenticated: true, passwordRequired: false, accessLogin: true });
  if (url === '/api/config') return Response.json({ botsRoot: '/generic/bots', executorUrl: null });
  if (url === '/api/settings') return Response.json(settings);
  if (url === '/api/bots' || url === '/api/bot-identities') return Response.json({ bots: [] });
  if (url === '/api/vault') return Response.json([]);
  return new Response('{}', { status: 404 });
}) as typeof fetch;
app.t3.onState = () => () => {}; app.t3.onReconnect = () => () => {}; app.t3.connect = () => {};
const flush = () => app.act(async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve)); });

test('switching the language translates the open screen and keeps what you were typing', async () => {
  await app.startI18n();
  const root = app.createRoot(document.body.appendChild(document.createElement('main')));
  try {
    await app.act(async () => root.render(app.h(app.App)));
    await flush();
    await app.act(async () => { app.useApp.setState({ settingsPane: 'account' }); app.openDialog('settings'); });
    await flush();
    const field = document.querySelector('input[aria-label="Your name"]') as HTMLInputElement;
    assert.ok(field);
    await app.act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(field, 'Half-typed name');
      field.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await app.act(async () => { await app.setLanguage('es'); });
    await flush();
    const same = document.querySelector('input[aria-label="Tu nombre"]') as HTMLInputElement;
    assert.equal(same, field);
    assert.equal(same.value, 'Half-typed name');
  } finally { await app.act(async () => root.unmount()); }
});
