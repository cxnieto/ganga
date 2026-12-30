// Loads the real extension in Chrome. Every address leads to a server on this computer, so no test touches Amazon.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { list, lost, product } from './pages.js'

const dir = mkdtempSync(join(tmpdir(), 'ganga-'))
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${dir}/k`, '-out', `${dir}/c`, '-days', '2', '-subj', '/CN=test'], { stdio: 'ignore' })
const A = 'B0TESTAAA1', B = 'B0TESTBBB2', C = 'B0TESTCCC3', D = 'B0TESTDDD4', E = 'B0TESTEEE5'
const names = { [A]: 'Nimbo WH-7000XM Wireless Headphones', [B]: 'Trapiche Keyboard 75 with light', [C]: 'Cobalto X2 SSD 2TB', [D]: 'Farol desk lamp', [E]: 'Sendero backpack 28 L <img src=x onerror=alert(1)>' }
const line = a => ({ asin: a, title: names[a].replace(/</g, '&lt;'), price: { [A]: '149.00', [B]: '79.99', [C]: '118.00', [E]: '64.90' }[a] })
const asked = []
const answers = {
  'www.amazon.com/hz/wishlist/ls/ABC': list([A, B, C, D].map(line), [E].map(line)),
  [`www.amazon.com/dp/${A}`]: product({ title: names[A], brand: 'Nimbo', price: ['$', '149', '00'], was: '$249.00', weight: '1.1 pounds', send: '$24.50 Shipping & Import Charges to Panama' }),
  [`www.amazon.com/Some-name/dp/${B}/ref=x`]: product({ title: names[B], brand: 'Trapiche', price: ['$', '79', '99'], was: '$129.99', coupon: 'Apply 10% coupon', weight: '2.407 pounds' }),
  [`www.amazon.com/dp/B0NOTMINE1`]: product({ title: 'Something else', price: ['$', '20', '00'], was: '$30.00', label: 'Typical price:' }),
  [`www.amazon.com/dp/B0STRANGE1`]: '<!doctype html><body><h1 id="productTitle">A page that changed</h1><div>$ twenty</div>',
  [`www.amazon.es/dp/${A}`]: product({ title: 'Nimbo WH-7000XM auriculares', price: ['€', '96', '00'], to: 'Panamá', send: '12,00 € de envío e importación a Panamá' }),
  'api.frankfurter.dev/v1/latest': JSON.stringify({ base: 'USD', date: '2026-12-24', rates: { EUR: 0.8, MXN: 20, GBP: 0.7 } }),
  'feeds.feedburner.com/SlickdealsnetFP': `<rss><channel><item><title>Nimbo WH-7000XM Headphones $129 + Free Shipping</title><link>https://slickdeals.net/f/1</link><pubDate>${new Date().toUTCString()}</pubDate></item><item><title>Case for Nimbo WH-7000XM $9</title><link>https://slickdeals.net/f/2</link></item></channel></rss>`,
  'www.promodescuentos.com/rss/hot': '<rss><channel><item><title>Otra cosa $100</title><link>https://www.promodescuentos.com/1</link></item></channel></rss>'
}
const server = createServer({ key: readFileSync(`${dir}/k`), cert: readFileSync(`${dir}/c`) }, (q, r) => {
  const at = `${q.headers.host}${q.url.split('?')[0]}`
  asked.push(at)
  const body = answers[at] ?? (at.startsWith('www.amazon.') && !at.includes('favicon') ? lost : null)
  r.writeHead(body ? 200 : 404, { 'content-type': at.includes('frankfurter') ? 'application/json' : /rss|feed/.test(at) ? 'application/xml' : 'text/html' }).end(body ?? '')
})
await new Promise(ok => server.listen(0, '127.0.0.1', ok))
const extension = resolve(import.meta.dirname, '../extension')
const context = await chromium.launchPersistentContext(join(dir, 'p'), { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: false, locale: 'es-PA', viewport: { width: 1320, height: 900 }, ignoreHTTPSErrors: true, args: ['--headless=new', '--no-sandbox', '--no-proxy-server', '--ignore-certificate-errors', '--lang=es', `--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`, `--disable-extensions-except=${extension}`, `--load-extension=${extension}`] })
const errors = []
context.on('page', p => { p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => { errors.push('dialog'); d.dismiss() }) })
const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
worker.on('console', m => m.type() === 'error' && errors.push(m.text()))
const id = new URL(worker.url()).host
const saved = key => worker.evaluate(k => chrome.storage.local.get(k).then(s => s[k]), key)
const until = async (f, what) => { for (let i = 0; i < 60; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 250)) } throw new Error(`Never happened: ${what}`) }
const shot = async (p, n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: n !== 'badge' })
const step = async (name, f) => { try { await f(); console.log(`ok   ${name}`) } catch (e) { console.log(`FAIL ${name}`); console.log(errors, asked.slice(-12)); await shot(context.pages().at(-1), 'fail').catch(() => {}); await context.close(); throw e } }

const ui = await context.newPage()
const amazon = await context.newPage()
const box = amazon.locator('#ganga-box')
await step('the empty page says what to do', async () => {
  await ui.goto(`chrome-extension://${id}/list.html`)
  await worker.evaluate(() => chrome.storage.local.set({ lang: 'es' }))
  await ui.getByText('Trae tu lista de Amazon').waitFor()
  await until(async () => (await saved('deals'))?.list.length === 3, 'deals')
  assert.deepEqual((await saved('deals')).failed.sort(), ['chollometro', 'dealnews'])
  await shot(ui, 'empty')
})
await step('reads the list that the person opens, and the rest when it loads', async () => {
  await amazon.goto('https://www.amazon.com/hz/wishlist/ls/ABC')
  await box.getByText('Ganga leyó 4 productos').waitFor()
  await box.getByText('Baja hasta el final').waitFor()
  await amazon.evaluate(() => window.more())
  await box.getByText('Ganga leyó 5 productos de esta lista.', { exact: true }).waitFor()
  const items = await saved('items')
  assert.equal(Object.keys(items).length, 5)
  assert.equal(items[A].offers['www.amazon.com'].price, 149)
  assert.equal(items[D].offers['www.amazon.com'].out, true)
})
// Three months of prices, as if the person had been using it.
await worker.evaluate(async ([a, b, c]) => {
  const { items } = await chrome.storage.local.get('items'); const day = 864e5, now = Date.now()
  const past = f => Array.from({ length: 22 }, (_, i) => { const d = 90 - i * 4; return [now - d * day, f(d)] })
  items[a].offers['www.amazon.com'].history = past(() => 215); items[b].offers['www.amazon.com'].history = past(() => 72); items[c].offers['www.amazon.com'].history = past(d => (d > 21 ? 118 : 149))
  await chrome.storage.local.set({ items })
}, [A, B, C])
await step('says on the product page that the deal is real, and what it costs in Panama', async () => {
  await amazon.goto(`https://www.amazon.com/dp/${A}`)
  await box.getByText('Oferta de verdad').waitFor()
  await box.getByText('$173.50 puesto en Panamá').waitFor()
  await box.getByText('Directo de Amazon').waitFor()
  await shot(amazon, 'badge')
})
await step('catches the inflated one, with its coupon', async () => {
  await amazon.goto(`https://www.amazon.com/Some-name/dp/${B}/ref=x`)
  await box.getByText('Descuento inflado').waitFor()
  assert.equal((await saved('items'))[B].offers['www.amazon.com'].coupon, 8)
  assert.equal((await saved('items'))[B].pounds, 2.41)
})
await step('reads again when another option is chosen', async () => { await amazon.evaluate(() => window.change('49', '99')); await box.getByText('Oferta de verdad').waitFor(); await amazon.evaluate(() => window.change('79', '99')); await box.getByText('Descuento inflado').waitFor() })
await step('keeps nothing of a product that is not followed, until asked', async () => {
  await amazon.goto('https://www.amazon.com/dp/B0NOTMINE1')
  await box.getByText('Parece oferta').waitFor()
  assert.equal((await saved('items')).B0NOTMINE1, undefined)
  await box.getByText('Seguir este precio').click()
  await box.getByText('Está en tu lista de Ganga').waitFor()
  assert.equal((await saved('items')).B0NOTMINE1.offers['www.amazon.com'].price, 20)
})
await step('says so when it cannot read a page', async () => { await amazon.goto('https://www.amazon.com/dp/B0STRANGE1'); await box.getByText('no pudo leer el precio').waitFor() })
await step('the page puts each thing in its place', async () => {
  await ui.bringToFront()
  await ui.getByRole('heading', { level: 1, name: '1 oferta de verdad' }).waitFor()
  const row = a => ui.locator(`[data-asin="${a}"]`)
  await row(A).getByText('Oferta de verdad').waitFor(); await row(B).getByText('Descuento inflado').waitFor(); await row(C).getByText('Subió para bajar').waitFor(); await row(D).getByText('Agotado').waitFor(); await row(E).getByText('Aún no lo sé').waitFor()
  await row(A).getByText('Visto en Slickdeals').waitFor()
  assert.equal(await ui.locator('.item img[src="x"]').count(), 0)
  await ui.getByRole('button', { name: /^Inflados/ }).click()
  assert.equal(await ui.locator('.item').count(), 2)
  await ui.getByRole('button', { name: /^Todo/ }).click()
})
await step('compares other stores only when asked, and closes what it opened', async () => {
  assert.ok(!asked.some(a => a.startsWith('www.amazon.es')))
  await ui.getByRole('button', { name: `Ver más: ${names[A]}` }).click()
  const before = context.pages().length
  await ui.getByRole('button', { name: 'Comparar en otras Amazon' }).click()
  const row = ui.locator(`[data-asin="${A}"]`)
  await row.getByText('En Amazon ES te sale $38.50 menos').waitFor()
  await until(async () => (await row.getByText('No está en esta tienda').count()) === 2, 'missing')
  await until(() => context.pages().length === before, 'tabs closed')
  await ui.bringToFront(); await ui.waitForTimeout(400)
  await shot(ui, 'list')
})
await step('the target price', async () => { await ui.getByLabel('Avísame si llega a').fill('140'); await ui.getByLabel('Avísame si llega a').blur(); await ui.locator(`[data-asin="${A}"]`).getByText('Llegó a tu precio').waitFor(); assert.equal((await saved('items'))[A].target, 140) })
await step('settings change the sums', async () => {
  await ui.getByRole('button', { name: 'Ajustes' }).click(); await shot(ui, 'settings')
  await ui.getByLabel('Tarifa por libra').fill('2'); await ui.getByRole('button', { name: 'Guardar', exact: true }).click()
  await until(async () => (await saved('settings'))?.rate === 2, 'saved')
})
await step('remove and undo', async () => {
  await ui.getByRole('button', { name: 'Quitar' }).click()
  await until(async () => !(await saved('items'))[A], 'removed')
  await ui.getByRole('button', { name: 'Deshacer' }).click()
  await until(async () => (await saved('items'))[A]?.target === 140, 'back')
})
await step('a page cannot order the extension about', async () => assert.equal(await amazon.evaluate(() => typeof chrome.runtime?.sendMessage), 'undefined'))
await step('the example, in English and on a narrow window', async () => {
  await worker.evaluate(() => chrome.storage.local.clear()); await ui.reload()
  await ui.getByText(/See an example|Ver un ejemplo/).click(); await ui.locator('.item').nth(4).waitFor()
  if (await ui.getByRole('button', { name: 'Español' }).count()) await ui.getByRole('button', { name: 'Español' }).click()
  await ui.getByText('productos inventados').waitFor(); await ui.waitForTimeout(400)
  await shot(ui, 'example')
  await ui.getByRole('button', { name: /^Ver más/ }).first().click(); await shot(ui, 'example-open')
  await ui.setViewportSize({ width: 420, height: 860 })
  assert.ok(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'too wide')
  await shot(ui, 'narrow')
})
await step('no errors, and nothing left this computer but what it says', async () => {
  assert.deepEqual(errors, [])
  const hosts = new Set(asked.map(a => a.split('/')[0]))
  for (const h of hosts) assert.match(h, /amazon|frankfurter|feedburner|promodescuentos|chollometro|google|gvt1/, h)
})
await context.close()
server.close()
