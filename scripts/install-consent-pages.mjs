import fs from 'node:fs';
import path from 'node:path';

const checkOnly = process.argv.includes('--check');
if (process.argv.slice(2).some((arg) => arg !== '--check')) {
  throw new Error('Usage: node scripts/install-consent-pages.mjs [--check]');
}

// Discover published languages instead of fixing the site at its original 41 pages.
const dirs = fs.readdirSync('.', { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^[a-z]{2}$/.test(entry.name))
  .map((entry) => entry.name)
  .sort();
const files = ['index.html'];
const search = (folder) => {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const name = path.join(folder, entry.name);
    if (entry.isDirectory()) search(name);
    else if (entry.isFile() && entry.name === 'index.html') files.push(name);
  }
};
for (const dir of dirs) search(dir);
if (!dirs.length || files.length === 1) throw new Error('No published language pages found');

const src = '<script src="/bfl-knowledge-consent.js" defer></script>';
const consentTags = /<script\b[^>]*\bsrc\s*=\s*(["'])\/?bfl-knowledge-consent\.js\1[^>]*>\s*<\/script\s*>/gi;
// These are the old generated page-local listeners. Their only replacement is
// the shared consent-gated sender, so a click cannot go through two senders.
const inlineScripts = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script\s*>/gi;
const changes = [];

// Validate the complete batch before writing, so an invalid page cannot leave a
// partially changed publication behind.
for (const file of files) {
  const original = fs.readFileSync(file, 'utf8');
  let html = original;
  if (!html.includes('</head>')) throw new Error('Missing HEAD in ' + file);
  const tags = [...html.matchAll(consentTags)];
  if (tags.length > 1) throw new Error('Duplicate consent tag in ' + file);
  if (!tags.length) html = html.replace('</head>', src + '</head>');
  html = html.replace(inlineScripts, (tag, body) => {
    if (!body.includes('window.dataLayer.push(payload);')) return tag;
    if (!body.includes('const classifyDestination') || !body.includes("document.addEventListener('click'") || !body.includes('knowledge_')) {
      throw new Error('Unrecognised page-local analytics in ' + file);
    }
    return '';
  });
  if (html.includes('window.dataLayer.push(payload);')) throw new Error('Page-local analytics remain in ' + file);
  if (html !== original) changes.push({ file, html });
}

if (checkOnly && changes.length) {
  throw new Error('Consent protection needs installation in ' + changes.length +
    ' page(s): ' + changes.map(({ file }) => file).join(', ') +
    '. Run node scripts/install-consent-pages.mjs and commit the corrected pages before publication.');
}
if (!checkOnly) {
  for (const { file, html } of changes) fs.writeFileSync(file, html);
}
console.log('PASS: checked ' + files.length + ' pages across ' + dirs.length +
  ' languages; ' + (checkOnly ? 'no changes required' : changes.length + ' pages updated') +
  '; all commercial events consent-gated.');
