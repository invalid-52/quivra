// Run with a dedicated synthetic test account. Uses the deployed API and two isolated browsers.
import { chromium } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

const {
  QUIVRA_QA_EMAIL: email,
  QUIVRA_QA_PASSWORD: password,
  VITE_SUPABASE_URL: url,
  VITE_SUPABASE_PUBLISHABLE_KEY: key,
} = process.env;
const origin = process.env.QUIVRA_QA_ORIGIN;
if (!origin || !email || !password || !url || !key)
  throw Error(
    'Configure the synthetic test account, target origin and public Supabase settings.',
  );
const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const login = await client.auth.signInWithPassword({ email, password });
if (login.error) throw Error('Test account sign-in failed.');
const token = login.data.session.access_token;
async function api(op, body = {}, authenticated = false) {
  const response = await fetch(url + '/functions/v1/relay', {
    method: 'POST',
    headers: {
      apikey: key,
      'Content-Type': 'application/json',
      ...(authenticated ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify({ op, ...body }),
  });
  return { status: response.status, data: await response.json() };
}
const browser = await chromium.launch({ channel: 'chrome' });
const sender = await browser.newContext(),
  receiver = await browser.newContext({
    viewport: { width: 390, height: 844 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
const a = await sender.newPage(),
  b = await receiver.newPage();
const prefix = 'Relay QA ' + crypto.randomUUID().slice(0, 8);
const content = 'Synthetic field notes\nSecond line',
  protection = 'synthetic protection';
const owned = [];
try {
  await a.goto(origin + '/account');
  await a.getByLabel('Email Address').fill(email);
  await a.getByLabel('Password', { exact: true }).fill(password);
  await a
    .getByRole('button', { name: 'Sign In to QUIVRA', exact: true })
    .click();
  await a.getByLabel('Email Address').waitFor({ state: 'hidden' });
  await a.goto(origin + '/relay?create');
  await a.getByLabel('Clipboard title').fill(prefix);
  await a.getByLabel('Entry 1 content').fill(content);
  const samples = [
    'https://example.org https://example.com',
    'def relay():\n    return 42',
    '## Demo\n<img src=x onerror=alert(1)>',
  ];
  for (let i = 0; i < samples.length; i++) {
    await a.getByRole('button', { name: 'Add entry' }).click();
    await a.getByLabel('Entry ' + (i + 2) + ' content').fill(samples[i]);
  }
  await a.getByLabel('Protection password (optional)').fill(protection);
  await a.getByLabel('I approve sharing').check();
  await a.getByRole('button', { name: 'Generate Relay Code' }).click();
  await a.getByRole('heading', { name: 'Ready to share' }).waitFor();
  const code = await a.locator('output').innerText();
  assert.ok(/^QVR-(?:[2-9A-HJ-NP-Z]{4}-){2}[2-9A-HJ-NP-Z]{4}$/.test(code));
  const qr = a.getByRole('img', { name: 'QR code for this Relay' });
  assert.ok(await qr.evaluate((e) => e.complete && e.naturalWidth > 0));
  const bitmap = PNG.sync.read(await qr.screenshot());
  const scanned = jsQR(
    new Uint8ClampedArray(bitmap.data),
    bitmap.width,
    bitmap.height,
  );
  assert.ok(
    scanned?.data === origin + '/relay#' + code,
    'QR must encode the exact recipient link',
  );
  const list = await api('list', {}, true);
  const id = list.data.records.find((r) => r.title === prefix).id;
  owned.push(id);
  await b.goto(origin + '/relay#' + code);
  await b.getByRole('button', { name: 'Retrieve Clipboard' }).click();
  await b.getByText('A valid Relay password is required.').waitFor();
  await b.getByLabel('Relay password (if required)').fill(protection);
  await b.getByRole('button', { name: 'Retrieve Clipboard' }).click();
  await b.getByRole('heading', { name: prefix }).waitFor();
  assert.equal(await b.locator('fieldset pre').first().textContent(), content);
  assert.equal(
    await b.locator('fieldset a[href^="https://example."]').count(),
    2,
  );
  assert.equal(
    await b.locator('fieldset article img,fieldset article script').count(),
    0,
  );
  await b
    .getByRole('button', { name: 'Copy entry', exact: true })
    .first()
    .click();
  assert.equal(
    (await b.evaluate(() => navigator.clipboard.readText())).replaceAll(
      '\r\n',
      '\n',
    ),
    content,
  );
  const download = b.waitForEvent('download');
  await b.getByRole('button', { name: 'Download clipboard' }).click();
  assert.equal((await download).suggestedFilename(), 'relay.txt');
  await b.getByRole('button', { name: 'Save to My QUIVRA' }).first().click();
  await b.getByText('Saved to your QUIVRA workspace.').waitFor();
  await b.goto(origin + '/library');
  await b.getByRole('heading', { name: prefix + ' · 1' }).waitFor();
  console.log(
    'PASS sender, independent mobile recipient, password, links, multi-entry, code, Markdown filtering, QR image, direct link, clipboard, download, guest import',
  );
  assert.equal((await api('revoke', { id })).status, 401);
  const rotate = await api('rotate', { id }, true);
  assert.equal(rotate.status, 200);
  assert.equal(
    (await api('retrieve', { code, password: protection })).status,
    404,
  );
  assert.equal((await api('revoke', { id }, true)).status, 200);
  assert.equal(
    (await api('retrieve', { code: rotate.data.code, password: protection }))
      .status,
    404,
  );
  const payload = {
    title: prefix + ' limit',
    minutes: 5,
    maximum: 1,
    items: [{ kind: 'text', language: '', content }],
  };
  const once = await api('create', payload, true);
  assert.equal(once.status, 200);
  owned.push(once.data.id);
  const statuses = await Promise.all(
    [1, 2].map(
      async () => (await api('retrieve', { code: once.data.code })).status,
    ),
  );
  assert.deepEqual(statuses.sort(), [200, 410]);
  assert.equal((await api('retrieve', { code: 'invalid' })).status, 400);
  assert.equal(
    (
      await api(
        'create',
        { ...payload, items: [{ kind: 'text', content: 'a'.repeat(65537) }] },
        true,
      )
    ).status,
    413,
  );
  assert.equal(
    (
      await api(
        'create',
        { ...payload, items: Array(21).fill(payload.items[0]) },
        true,
      )
    ).status,
    400,
  );
  console.log(
    'PASS anonymous management denial, owner rotation, revocation, atomic one-time limit, invalid code, size and entry limits',
  );
} finally {
  for (const id of owned) await api('delete', { id }, true);
  await browser.close();
}
