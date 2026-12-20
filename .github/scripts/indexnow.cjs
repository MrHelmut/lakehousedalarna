const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');

const origin = 'https://lakehousedalarna.com';
const key = 'a5b2d3b33bd941b286965ca465a3bf93';
const keyFile = key + '.txt';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function publicPages(xml) {
  return [...new Set([...xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)].map(m => m[1].trim()))]
    .filter(value => {
      try {
        const u = new URL(value);
        return u.origin === origin && !u.search && !u.hash &&
          /^\/(?:[a-zA-Z0-9_-]+\/)*(?:[a-zA-Z0-9_-]+\.html)?$/.test(u.pathname) &&
          !u.pathname.startsWith('/privacy/');
      } catch { return false; }
    });
}
function localPath(url) {
  const path = new URL(url).pathname.slice(1);
  return path.endsWith('/') || !path ? path + 'index.html' : path;
}
function selectPages(current, previous, changed, all) {
  return current.filter(url => all || changed.has(localPath(url)) ||
    (changed.has('sitemap.xml') && !previous.includes(url)));
}
function git(...args) {
  return execFileSync('git', args, {encoding:'utf8', maxBuffer: 8 * 1024 * 1024});
}
const normalized = text => text.replace(/\r\n/g, '\n').trim();
async function get(url) {
  const r = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(15000), headers:{'Cache-Control':'no-cache'}});
  if (!r.ok) throw new Error('Public URL not yet available: ' + url + ' (' + r.status + ')');
  return r.text();
}
async function main() {
  const current = publicPages(fs.readFileSync('sitemap.xml','utf8'));
  const manual = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch';
  let previous = [], changed = new Set(), all = manual;
  if (!manual) {
    const before = process.env.BEFORE_SHA || '';
    const after = process.env.AFTER_SHA || '';
    if (!/^[a-f0-9]{40}$/.test(before) || /^0+$/.test(before) || !/^[a-f0-9]{40}$/.test(after))
      throw new Error('Missing valid push range; use a manual dispatch.');
    changed = new Set(git('diff','--name-only','-z', before, after).split('\0').filter(Boolean));
    all = changed.has(keyFile);
    if (!all && changed.has('sitemap.xml')) {
      previous = publicPages(git('show', before + ':sitemap.xml'));
    }
  }
  const urls = selectPages(current, previous, changed, all);
  if (!urls.length) {console.log('No changed public guest pages. Nothing submitted.'); return;}
  if (urls.length > 100) throw new Error('Unexpectedly large public URL batch; review before submitting.');
  for (const url of urls) {
    if (!fs.existsSync(localPath(url))) throw new Error('Sitemap URL does not map to a local HTML file: ' + url);
  }
  // Wait until Pages serves the verification file, sitemap, and changed HTML.
  // Never publish anything or modify the repository.
  let ready = false;
  for (let attempt = 0; attempt < 20; ++attempt) {
    try {
      if (normalized(await get(origin + '/' + keyFile)) !== key) throw new Error('Key not yet published.');
      const live = publicPages(await get(origin + '/sitemap.xml'));
      if (JSON.stringify([...live].sort()) !== JSON.stringify([...current].sort()))
        throw new Error('Live sitemap does not match the deployed commit.');
      for (const url of urls.filter(u => changed.has(localPath(u)) || (changed.has('sitemap.xml') && !previous.includes(u)))) {
        if (normalized(await get(url)) !== normalized(fs.readFileSync(localPath(url), 'utf8')))
          throw new Error('Updated page not yet published: ' + url);
      }
      ready = true; break;
    } catch (error) {
      console.log('Waiting for live publication (' + (attempt + 1) + '/20): ' + error.message);
      if (attempt < 19) await delay(30000);
    }
  }
  if (!ready) throw new Error('Live publication could not be verified; no URLs submitted.');
  const payload = {host:new URL(origin).hostname, key, keyLocation:origin + '/' + keyFile, urlList:urls};
  const r = await fetch('https://api.indexnow.org/indexnow', {method:'POST',
    headers:{'Content-Type':'application/json; charset=utf-8'}, body:JSON.stringify(payload),
    signal:AbortSignal.timeout(30000)});
  if (![200,202].includes(r.status)) throw new Error('IndexNow returned HTTP ' + r.status);
  console.log('IndexNow accepted ' + urls.length + ' public URLs (HTTP ' + r.status + ').');
  for (const url of urls) console.log(url);
}
if (process.argv.includes('--self-test')) {
  const xml = '<urlset><url><loc>' + origin + '/en/house/</loc></url><url><loc>' + origin +
    '/sv/huset/</loc></url><url><loc>' + origin + '/privacy/en.html</loc></url><url><loc>https://example.com/</loc></url></urlset>';
  const all = publicPages(xml);
  assert.deepEqual(all,[origin+'/en/house/',origin+'/sv/huset/']);
  assert.deepEqual(selectPages(all,[],new Set(['availability.json']),false),[]);
  assert.deepEqual(selectPages(all,[],new Set(['internal/admin.html']),false),[]);
  assert.deepEqual(selectPages(all,[],new Set(['en/house/index.html']),false),[origin+'/en/house/']);
  assert.deepEqual(selectPages(all,[origin+'/en/house/'],new Set(['sitemap.xml']),false),[origin+'/sv/huset/']);
  assert.deepEqual(selectPages(all,[],new Set(),true),all);
  console.log('IndexNow URL selection self-tests passed.');
} else main().catch(error => {console.error(error.message); process.exitCode = 1;});
