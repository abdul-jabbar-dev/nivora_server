// Runs the built server against a throwaway Postgres and calls it over HTTP.
// TEST_DATABASE_URL must be a local database: it is wiped on every run.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { generateKeyPairSync, sign, createHmac, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const DB = process.env.TEST_DATABASE_URL;
if (!DB || !/@(127\.0\.0\.1|localhost)[:/]/.test(DB)) {
  throw new Error('Set TEST_DATABASE_URL to a local database (it will be wiped).');
}

const ROOT = resolve(import.meta.dirname, '..');
const PORT = 3999;
const BASE = `http://127.0.0.1:${PORT}`;
const SECRET = 'test-admin-secret-0123456789';
const APP_SECRET = 'test-app-secret';
const ADMIN = { 'x-admin-secret': SECRET };

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
function userToken(sub = randomUUID()) {
  const data = `${b64({ alg: 'ES256', typ: 'JWT', kid: 'k1' })}.${b64({
    sub, email: `${sub}@test.local`, exp: Math.floor(Date.now() / 1000) + 600,
  })}`;
  const sig = sign('sha256', Buffer.from(data), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return { sub, headers: { Authorization: `Bearer ${data}.${sig.toString('base64url')}` } };
}

let server, jwks, work, log = '';

async function call(method, path, { headers = {}, body } = {}) {
  const isForm = body instanceof FormData;
  const res = await fetch(BASE + path, {
    method,
    headers: isForm || body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : isForm || typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json };
}

async function makeProduct(extra = {}) {
  const slug = `p-${randomUUID()}`;
  const res = await call('POST', '/products', {
    headers: ADMIN,
    body: { name: slug, slug, price: 100, imageUrl: 'x.png', stock: 10, sourceInfo: { name: 'Supplier', number: '017' }, ...extra },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

const orderBody = (items, extra = {}) => ({
  items, customerName: 'Rahim', address: 'Road 1', phoneNumber: '01700000000',
  paymentMethod: 'cod', shippingMethod: 'nationwide', ...extra,
});
const stockOf = async (id) => (await call('GET', `/products/admin/${id}`, { headers: ADMIN })).body.stock;

function file(folder, { name = 'a.png', type = 'image/png' } = {}) {
  const form = new FormData();
  form.append('folder', folder);
  form.append('files', new Blob([Buffer.from('fake')], { type }), name);
  return form;
}

before(async () => {
  execFileSync('npx', ['prisma', 'db', 'push', '--force-reset', '--skip-generate', '--accept-data-loss'], {
    cwd: ROOT, env: { ...process.env, DATABASE_URL: DB, DIRECT_URL: DB }, stdio: 'pipe',
  });
  jwks = createServer((_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'ES256', use: 'sig' }] }));
  });
  await new Promise((r) => jwks.listen(0, '127.0.0.1', r));
  work = mkdtempSync(join(tmpdir(), 'nivora-'));
  server = spawn('node', [join(ROOT, 'dist/main.js')], {
    cwd: work, // away from any .env file
    env: {
      PATH: process.env.PATH, PORT: String(PORT), DATABASE_URL: DB, DIRECT_URL: DB,
      SUPABASE_JWKS_URL: `http://127.0.0.1:${jwks.address().port}/jwks`,
      ADMIN_SECRET: SECRET, ADMIN_EMAIL: 'boss@test.local', STORAGE_PROVIDER: 'local',
      BACKEND_URL: BASE, 
    },
  });
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 100; i++) {
    try { await fetch(BASE + '/'); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error('server did not start:\n' + log);
});

after(() => {
  server?.kill();
  jwks?.close();
  if (work) rmSync(work, { recursive: true, force: true });
});

test('admin: only the configured secret works', async () => {
  assert.equal((await call('GET', '/users/admin/all', { headers: ADMIN })).status, 200);
  assert.equal((await call('GET', '/users/admin/all', { headers: { 'x-admin-secret': 'admin_secret_12345' } })).status, 401);
  assert.equal((await call('GET', '/users/admin/all', { headers: { Authorization: 'Bearer admin_secret_12345' } })).status, 401);
  const res = await call('GET', '/users/admin/all', { headers: userToken().headers });
  assert.equal(res.status, 403);
  assert.doesNotMatch(JSON.stringify(res.body), /test\.local/);
});

test('upload: guests may only send request photos', async () => {
  assert.equal((await call('POST', '/upload', { body: file('requests') })).status, 201);
  assert.equal((await call('POST', '/upload', { body: file('product') })).status, 403);
  assert.equal((await call('POST', '/upload', { body: file('reviews') })).status, 403);
  assert.equal((await call('POST', '/upload', { headers: userToken().headers, body: file('reviews') })).status, 201);
  assert.equal((await call('POST', '/upload', { headers: ADMIN, body: file('product') })).status, 201);
});

test('upload: bad folders and non-images are refused', async () => {
  assert.equal((await call('POST', '/upload', { headers: ADMIN, body: file('../../x') })).status, 400);
  assert.equal((await call('POST', '/upload', { headers: ADMIN, body: file('product', { name: 'x.html', type: 'text/html' }) })).status, 400);
  const res = await call('POST', '/upload', { body: file('requests', { name: 'x.html' }) });
  assert.match(res.body.urls[0], /\.png$/);
});

test('upload: cleanup is for the admin', async () => {
  assert.equal((await call('POST', '/upload/cleanup-temp')).status, 401);
  assert.equal((await call('POST', '/upload/cleanup-temp', { headers: userToken().headers })).status, 403);
});

test('orders: bad quantities are refused and change nothing', async () => {
  const p = await makeProduct();
  const { headers } = userToken();
  for (const quantity of [-5, 0, 1.5, 11, '2']) {
    const res = await call('POST', '/orders', { headers, body: orderBody([{ productId: p.id, quantity }]) });
    assert.equal(res.status, 400, `quantity ${quantity}: ${JSON.stringify(res.body)}`);
  }
  assert.equal((await call('POST', '/orders', { headers, body: orderBody([]) })).status, 400);
  assert.equal(await stockOf(p.id), 10);
});

test('orders: the server sets the price, shipping and variant', async () => {
  const p = await makeProduct();
  const { headers } = userToken();
  const res = await call('POST', '/orders', {
    headers, body: orderBody([{ productId: p.id, quantity: 2, variant: 'Color: Red, Size: M', price: 1 }], { total: 1 }),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.total, 320);
  assert.equal(res.body.items[0].variant, 'Color: Red, Size: M');
  assert.equal(res.body.items[0].product.sourceInfo, undefined);
});

test('orders: free shipping from the threshold', async () => {
  await call('PATCH', '/site-settings', { headers: ADMIN, body: { freeShippingThreshold: 500 } });
  const p = await makeProduct();
  const res = await call('POST', '/orders', { headers: userToken().headers, body: orderBody([{ productId: p.id, quantity: 5 }]) });
  assert.equal(res.body.total, 500);
  await call('PATCH', '/site-settings', { headers: ADMIN, body: { freeShippingThreshold: 0 } });
});

test('orders: the last item is sold once', async () => {
  const p = await makeProduct({ stock: 1 });
  const results = await Promise.all(Array.from({ length: 6 }, () =>
    call('POST', '/orders', { headers: userToken().headers, body: orderBody([{ productId: p.id, quantity: 1 }]) })));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(await stockOf(p.id), 0);
});

test('orders: cancelling returns the stock once', async () => {
  const p = await makeProduct();
  const { headers } = userToken();
  const order = (await call('POST', '/orders', { headers, body: orderBody([{ productId: p.id, quantity: 3 }]) })).body;
  assert.equal(await stockOf(p.id), 7);
  assert.equal((await call('POST', `/orders/${order.id}/cancel`, { headers })).status, 201);
  assert.equal((await call('POST', `/orders/${order.id}/cancel`, { headers })).status, 400);
  assert.equal(await stockOf(p.id), 10);
  const reopen = await call('PATCH', `/orders/admin/${order.id}/status`, { headers: ADMIN, body: { status: 'PROCESSING' } });
  assert.equal(reopen.status, 400);
});

test('orders: admin cancel and delete keep the stock right', async () => {
  const p = await makeProduct();
  const place = async () => (await call('POST', '/orders', { headers: userToken().headers, body: orderBody([{ productId: p.id, quantity: 2 }]) })).body;
  const a = await place();
  const b = await place();
  assert.equal((await call('PATCH', `/orders/admin/${a.id}/status`, { headers: ADMIN, body: { status: 'NOPE' } })).status, 400);
  await call('PATCH', `/orders/admin/${a.id}/status`, { headers: ADMIN, body: { status: 'CANCELLED' } });
  await call('DELETE', `/orders/admin/${a.id}`, { headers: ADMIN });
  await call('DELETE', `/orders/admin/${b.id}`, { headers: ADMIN });
  assert.equal(await stockOf(p.id), 10);
});

test('products: supplier details are for the admin only', async () => {
  const p = await makeProduct({ isTrending: true });
  for (const path of [`/products/${p.slug}`, '/products?limit=100', '/products/trending']) {
    assert.doesNotMatch(JSON.stringify((await call('GET', path)).body), /Supplier/, path);
  }
  const { headers } = userToken();
  await call('POST', '/cart/items', { headers, body: { productId: p.id, quantity: 1 } });
  await call('POST', '/watchlist', { headers, body: { productId: p.id } });
  assert.doesNotMatch(JSON.stringify((await call('GET', '/cart', { headers })).body), /Supplier/);
  assert.doesNotMatch(JSON.stringify((await call('GET', '/watchlist', { headers })).body), /Supplier/);
  assert.equal((await call('GET', `/products/admin/${p.id}`, { headers: ADMIN })).body.sourceInfo.name, 'Supplier');
  assert.equal((await call('GET', `/products/admin/${p.id}`)).status, 401);
});

test('products: hidden ones are not sold or shown', async () => {
  const p = await makeProduct({ visibleStatus: 'not show', isTrending: true });
  assert.equal((await call('GET', `/products/${p.slug}`)).status, 404);
  for (const path of ['/products?limit=100', '/products/trending']) {
    assert.ok(!JSON.stringify((await call('GET', path)).body).includes(p.id), path);
  }
  assert.ok(JSON.stringify((await call('GET', '/products/admin/list?limit=100', { headers: ADMIN })).body).includes(p.id));
  const order = await call('POST', '/orders', { headers: userToken().headers, body: orderBody([{ productId: p.id, quantity: 1 }]) });
  assert.equal(order.status, 400);
});

test('products: one with orders cannot be deleted', async () => {
  const p = await makeProduct();
  const { headers } = userToken();
  const order = (await call('POST', '/orders', { headers, body: orderBody([{ productId: p.id, quantity: 1 }]) })).body;
  assert.equal((await call('DELETE', `/products/${p.id}`, { headers: ADMIN })).status, 400);
  assert.equal((await call('GET', `/orders/${order.id}`, { headers })).body.items.length, 1);
});

test('product requests: the client cannot choose owner or status', async () => {
  const victim = userToken();
  await call('GET', '/users/profile', { headers: victim.headers });
  const body = { title: 'Shoe', customerName: 'A', customerPhone: '01700000000', userId: victim.sub, status: 'FULFILLED' };
  const guest = await call('POST', '/product-requests', { body });
  assert.equal(guest.status, 201);
  assert.equal(guest.body.userId, null);
  assert.equal(guest.body.status, 'PENDING');
  const me = userToken();
  await call('GET', '/users/profile', { headers: me.headers });
  assert.equal((await call('POST', '/product-requests', { headers: me.headers, body })).body.userId, me.sub);
  assert.equal((await call('POST', '/product-requests', { body: { title: '' } })).status, 400);
});

test('whatsapp webhook: unsigned calls are refused', async () => {
  // The keys are typed in the dashboard, not read from the environment.
  const save = (body) => call('PUT', '/whatsapp-config', { headers: ADMIN, body });
  assert.equal((await save({ accessToken: 'test-token', phoneNumberId: '1', appSecret: APP_SECRET })).status, 200);
  assert.equal((await call('GET', '/site-settings')).body.whatsappApi, true);
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  assert.equal((await call('POST', '/webhooks/whatsapp', { body, headers: { 'Content-Type': 'application/json' } })).status, 401);
  const sig = 'sha256=' + createHmac('sha256', APP_SECRET).update(body).digest('hex');
  const ok = await call('POST', '/webhooks/whatsapp', { body, headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': sig } });
  assert.equal(ok.status, 200);
  assert.equal((await save({ enabled: false })).status, 200);
  assert.equal((await call('GET', '/site-settings')).body.whatsappApi, false);
});

test('newsletter: saves an address once and lists it for the admin', async () => {
  assert.equal((await call('POST', '/newsletter', { body: { email: 'Fan@Test.local ' } })).status, 201);
  assert.equal((await call('POST', '/newsletter', { body: { email: 'fan@test.local' } })).status, 201);
  assert.equal((await call('POST', '/newsletter', { body: { email: 'nope' } })).status, 400);
  assert.equal((await call('GET', '/newsletter')).status, 401);
  const list = await call('GET', '/newsletter', { headers: ADMIN });
  assert.deepEqual(list.body.map((s) => s.email), ['fan@test.local']);
});

test('discounts: an expired offer is over', async () => {
  const old = await makeProduct({ offerPrice: 50, discountExpiryDate: '2020-01-01T00:00:00.000Z' });
  const live = await makeProduct({ offerPrice: 50, discountExpiryDate: '2999-01-01T00:00:00.000Z' });
  assert.equal((await call('GET', `/products/${old.slug}`)).body.offerPrice, null);
  assert.equal((await call('GET', `/products/${live.slug}`)).body.offerPrice, 50);
  const list = JSON.stringify((await call('GET', '/products?filter=discount&limit=100')).body);
  assert.ok(list.includes(live.id) && !list.includes(old.id));
  const res = await call('POST', '/orders', { headers: userToken().headers, body: orderBody([{ productId: old.id, quantity: 1 }]) });
  assert.equal(res.body.total, 220);
});

test('orders: a guest can order, and the admin sees who it was', async () => {
  const p = await makeProduct();
  const res = await call('POST', '/orders', {
    body: orderBody([{ productId: p.id, quantity: 1 }], { phoneNumber: '০১৭২৩-৫০২৭৪০', shippingMethod: 'sameday', paymentMethod: undefined }),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.userId, null);
  assert.equal(res.body.total, 170);
  assert.equal(res.body.phoneNumber, '01723502740');
  assert.equal(res.body.paymentMethod, 'cod');
  const admin = await call('GET', `/orders/admin/${res.body.id}`, { headers: ADMIN });
  assert.equal(admin.body.customerName, 'Rahim');
  assert.equal((await call('GET', `/products/${p.id}/analytics`, { headers: ADMIN })).body.recentPurchases[0].buyerName, 'Rahim');
  assert.equal((await call('GET', `/orders/${res.body.id}`)).status, 401);
});

test('orders: name and a Bangladeshi mobile number are required', async () => {
  const p = await makeProduct();
  const items = [{ productId: p.id, quantity: 1 }];
  const { headers } = userToken();
  for (const extra of [{ customerName: '' }, { phoneNumber: '12345' }, { address: ' ' }]) {
    assert.equal((await call('POST', '/orders', { headers, body: orderBody(items, extra) })).status, 400, JSON.stringify(extra));
  }
});

test('orders: one visitor cannot flood the shop', async () => {
  const p = await makeProduct();
  let last;
  for (let i = 0; i < 12; i++) last = await call('POST', '/orders', { body: orderBody([{ productId: p.id, quantity: 1 }]) });
  assert.equal(last.status, 429);
});

test('upload: only the admin may send a product video', async () => {
  const send = (headers, type, name) => {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(64)], { type }), name);
    return fetch(`${BASE}/upload/video`, { method: 'POST', headers, body: form });
  };
  assert.equal((await send({}, 'video/mp4', 'a.mp4')).status, 401);
  assert.equal((await send(userToken().headers, 'video/mp4', 'a.mp4')).status, 403);
  assert.equal((await send(ADMIN, 'text/html', 'a.mp4')).status, 400);
  const ok = await send(ADMIN, 'video/mp4', 'a.html');
  assert.equal(ok.status, 201);
  assert.match((await ok.json()).url, /\.mp4$/);
});

test('import: a bullet stays in its list, a lone section title is a heading', async () => {
  const { toHtml } = await import('../scripts/rich-text.mjs');
  assert.equal(toHtml('✨ প্রধান বৈশিষ্ট্য\n\n- এক\n- দুই'), '<h3>✨ প্রধান বৈশিষ্ট্য</h3><ul><li>এক</li><li>দুই</li></ul>');
  assert.equal(toHtml('একটি বাক্য।'), '<p>একটি বাক্য।</p>');
});

const raw = (method, path, body, headers = ADMIN) =>
  fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });

test('bad input is answered with a reason, never a server error', async () => {
  const cases = [
    ['GET', '/products?page=-1', 200], ['GET', '/products?page=abc&limit=-5&minPrice=x&minRating=y', 200],
    ['GET', '/orders/admin/all?page=abc', 200], ['GET', '/orders/admin/all?status=bogus', 400],
    ['GET', '/reviews/admin/all?page=abc', 200], ['GET', '/users/admin/all?page=abc', 200],
    ['POST', '/products', 400, {}], ['PATCH', '/products/nope', 404, { name: 'y' }],
    ['POST', '/products/categories', 400, {}], ['PATCH', '/products/categories/nope', 404, { name: 'a' }],
    ['POST', '/billboards', 400, {}], ['PATCH', '/billboards/nope', 404, { title: 'a' }],
    ['PATCH', '/product-requests/nope/status', 404, { status: 'REVIEWED' }],
    ['PATCH', '/site-settings', 400, { freeShippingThreshold: 'abc' }], ['PATCH', '/site-settings', 400, { freeShippingThreshold: -5 }],
  ];
  for (const [method, path, status, body] of cases) {
    assert.equal((await raw(method, path, body)).status, status, `${method} ${path} ${JSON.stringify(body)}`);
  }
  await raw('POST', '/products/categories', { name: 'One', slug: 'one-slug' });
  const twice = await raw('POST', '/products/categories', { name: 'Two', slug: 'one-slug' });
  assert.equal(twice.status, 409);
});

test('offer: it must be a real discount, and a new one is not born expired', async () => {
  const made = await (await raw('POST', '/products', { name: 'Offer lamp', slug: 'offer-lamp', price: 500, stock: 5, imageUrl: 'http://x.test/a.png' })).json();
  const patch = (body) => raw('PATCH', `/products/${made.id}`, body);
  for (const body of [{ offerPrice: -50 }, { offerPrice: 0 }, { offerPrice: 500 }, { offerPrice: 900 }, { price: -1 }, { stock: -3 }]) {
    assert.equal((await patch(body)).status, 400, JSON.stringify(body));
  }
  const shown = async () => (await (await raw('GET', '/products/offer-lamp', undefined, {})).json()).offerPrice;
  await patch({ offerPrice: 400, discountExpiryDate: new Date(Date.now() - 1000).toISOString() });
  assert.equal(await shown(), null);
  await patch({ offerPrice: 400 });
  assert.equal(await shown(), null, 'saving the form again does not revive an old offer');
  await patch({ offerPrice: 350 });
  assert.equal(await shown(), 350);
  assert.equal((await patch({ price: 300 })).status, 400, 'price may not drop to or below the offer');
});

test('banner: the line under its title is kept and shown', async () => {
  const made = await raw('POST', '/billboards', { title: 'Eid', subtitle: 'New lamps', imageUrl: 'x.png', link: '/shop' });
  assert.equal(made.status, 201);
  const list = await (await raw('GET', '/billboards', undefined, {})).json();
  assert.equal(list.find((b) => b.title === 'Eid').subtitle, 'New lamps');
});
