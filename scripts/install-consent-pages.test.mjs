import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const installer = fileURLToPath(new URL('./install-consent-pages.mjs', import.meta.url));
const tag = '<script src="/bfl-knowledge-consent.js" defer></script>';
const push = 'window.dataLayer.push(payload);';
const legacy = "const classifyDestination = () => 'course'; document.addEventListener('click', () => { const payload = {event:'knowledge_course_click'}; if (window.BioFarmLabConsent?.getAnalyticsConsent?.() === 'granted') window.dataLayer.push(payload); });";
const page = (body, tags = tag) => '<html><head>' + tags + '</head><body><script>' + body + '</script></body></html>';

function fixture(t, pages) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bfl-consent-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(pages)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return { dir, run: (...args) => spawnSync(process.execPath, [installer, ...args], { cwd: dir, encoding: 'utf8' }) };
}

test('new languages and more than 41 pages are included; installation is idempotent', (t) => {
  const pages = { 'index.html': page('') };
  for (let i = 0; i < 42; i++) pages['pt/article-' + i + '/index.html'] = page(legacy, '');
  pages['uk/index.html'] = page('');
  const { dir, run } = fixture(t, pages);
  const before = run('--check');
  assert.notEqual(before.status, 0);
  assert.match(before.stderr, /42 page\(s\)/);
  assert.equal(fs.readFileSync(path.join(dir, 'pt/article-0/index.html'), 'utf8'), pages['pt/article-0/index.html']);
  assert.equal(run().status, 0);
  const after = run('--check');
  assert.equal(after.status, 0, after.stderr);
  assert.match(after.stdout, /44 pages across 2 languages/);
  assert.equal(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), pages['index.html']);
  assert.match(run().stdout, /0 pages updated/);
});

test('duplicate tags abort the whole batch without partially repairing other pages', (t) => {
  const original = page(legacy, '');
  const { dir, run } = fixture(t, { 'index.html': original, 'pl/index.html': page('', tag + tag) });
  const result = run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Duplicate consent tag/);
  assert.equal(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), original);
});


test('legacy senders are removed but unrelated scripts are preserved', (t) => {
  const { dir, run } = fixture(t, { 'index.html':page(legacy), 'en/index.html':page(legacy) + '<script type="application/ld+json">{"@type":"Article"}</script>' });
  assert.equal(run().status,0);
  const result=fs.readFileSync(path.join(dir,'en/index.html'),'utf8');
  assert.equal(result.includes('dataLayer.push(payload)'),false);
  assert.ok(result.includes('{"@type":"Article"}'));
  assert.equal(run('--check').status,0);
});

test('an unrecognised event sender aborts without changing another page', (t) => {
  const original=page(legacy,'');
  const { dir, run }=fixture(t,{'index.html':original,'en/index.html':page(push)});
  const result=run();
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/Unrecognised page-local analytics/);
  assert.equal(fs.readFileSync(path.join(dir,'index.html'),'utf8'),original);
});
