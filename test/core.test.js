import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DAY, SURE, days, follow, judge, keep, landed, match, readFeed, settings, toNumber, usd, verdict } from '../extension/core.js'

const now = Date.UTC(2026, 11, 26, 15)
const at = (...pairs) => pairs.map(([ago, price]) => [now - ago * DAY, price])
const flat = (price, from = 90, to = 2, step = 6) => { const l = []; for (let d = from; d >= to; d -= step) l.push([d, price]); return at(...l) }
const is = v => verdict(v, now).is

describe('is it a deal?', () => {
  it('yes, when it is well under what it cost and as low as ever', () => { const v = verdict({ price: 149, history: flat(215) }, now); assert.equal(v.is, 'real'); assert.equal(v.off, 0.31); assert.equal(v.usual, 215) })
  it('a good price that was lower before is only good', () => assert.equal(is({ price: 180, history: [...at([150, 130]), ...flat(215)] }), 'good'))
  it('no, when it costs what it always did, whatever is crossed out', () => { const v = verdict({ price: 80, reference: { price: 130, kind: 'list' }, history: flat(80) }, now); assert.equal(v.is, 'fake'); assert.equal(v.claimed, 0.38) })
  it('no, when it went up first', () => assert.equal(is({ price: 100, reference: { price: 150, kind: 'was' }, history: [...at([80, 100], [60, 101], [40, 100]), ...at([14, 149], [9, 149], [4, 149])] }), 'raised'))
  it('going up for real is not a trick', () => assert.equal(is({ price: 149, history: [...flat(100, 90, 25), ...at([14, 149], [9, 149])] }), 'high'))
  it('normal and dear', () => { assert.equal(is({ price: 101, history: flat(100) }), 'usual'); assert.equal(is({ price: 120, history: flat(100) }), 'high') })
  it('without enough days it says so', () => { assert.equal(is({ price: 50, reference: { price: 100, kind: 'list' }, history: at([1, 50]) }), 'new'); assert.equal(is({ price: 50, history: at([3, 90], [2, 90], [1, 90], [1.5, 90], [0.9, 90]) }), 'new') })
  it("Amazon's typical price is worth something, the list price is not", () => { assert.equal(is({ price: 70, reference: { price: 100, kind: 'typical' } }), 'likely'); assert.equal(is({ price: 70, reference: { price: 100, kind: 'list' } }), 'new') })
  it('sold out is not a deal', () => assert.equal(is({ price: null }), 'out'))
  it('today does not count as history', () => assert.deepEqual(days([[now, 5], [now + 1000, 4], [now - DAY, 9]]).map(d => d[1]), [9, 4]))
})

describe('what it costs at home', () => {
  const rates = { EUR: 0.8, MXN: 20 }
  const offer = (more = {}) => ({ store: 'www.amazon.com', price: 60, currency: 'USD', coupon: 0, pounds: 2.2, ...more })
  it('under 100 there are no taxes in Panama', () => { const c = landed(offer(), rates, settings); assert.equal(c.pounds, 3); assert.equal(c.total, 60 + 4.2 + 10.5) })
  it('over 100 it adds duty and then ITBMS on top', () => { const c = landed(offer({ price: 200, pounds: 1 }), rates, settings); const cif = 203.5, duty = cif * 0.1; assert.equal(c.total, Math.round((200 + 14 + 3.5 + duty + (cif + duty) * 0.07) * 100) / 100); assert.ok(c.guess) })
  it('straight from Amazon wins when it is cheaper, with its charges already inside', () => { const c = landed(offer({ price: 200, delivery: { cost: 20, currency: 'USD', taxes: true, to: 'Panama' } }), rates, settings); assert.equal(c.way, 'direct'); assert.equal(c.total, 220); assert.equal(c.ways.length, 2) })
  it('shipping to another country does not count', () => assert.equal(landed(offer({ delivery: { cost: 0, currency: 'USD', to: 'Miami 33166' } }), rates, settings).way, 'mailbox'))
  it('coupons and other currencies', () => { const c = landed({ store: 'www.amazon.es', price: 80, currency: 'EUR', coupon: 8, delivery: { cost: 16, currency: 'EUR', taxes: true, to: 'Panamá' } }, rates, settings); assert.equal(c.net, 90); assert.equal(c.total, 110) })
  it('another store that says nothing about Panama has no total', () => assert.equal(landed({ store: 'www.amazon.de', price: 80, currency: 'EUR' }, rates, settings).total, undefined))
  it('no exchange rate, no guess', () => { assert.equal(usd(10, 'EUR', undefined), null); assert.equal(landed({ store: 'www.amazon.de', price: 80, currency: 'EUR' }, undefined, settings), null) })
})

const sony = 'Sony WH-1000XM5 Wireless Industry Leading Noise Canceling Headphones with Auto Noise Canceling Optimizer, Black'
const ssd = 'Samsung 990 PRO SSD 2TB PCIe 4.0 M.2 2280 Internal Solid State Hard Drive, MZ-V9P2T0B/AM'
const pan = 'Lodge Cast Iron Skillet, 10.25-Inch, Pre-Seasoned'
const mouse = 'Logitech G502 HERO High Performance Wired Gaming Mouse, HERO 25K Sensor'
const chair = 'Razer Iskur V2 X Ergonomic Gaming Chair, Black'
const kindle = 'Amazon Kindle Paperwhite (16 GB) – Our fastest Kindle ever, with 7" display'
const pairs = [
  [sony, 'Sony WH-1000XM5 Noise Canceling Headphones $228 + Free Shipping', true], [sony, 'Audífonos Sony WH1000XM5 a $4,299 en Amazon', true], [sony, 'Sony WH-1000XM4 Wireless Headphones $198', false], [sony, 'Hard case for Sony WH-1000XM5 $12', false], [sony, 'Sony WF-1000XM5 Earbuds $199', false], [sony, 'Sony Bravia 55" TV $799', false], [sony, 'Refurbished Sony WH-1000XM5 $170', false],
  [ssd, 'Samsung 990 PRO 2TB NVMe SSD $129.99', true], [ssd, '2TB Samsung 990 Pro PCIe 4.0 SSD $140 + Free S/H', true], [ssd, 'Samsung 990 PRO 4TB SSD $259', false], [ssd, 'Samsung 980 PRO 2TB SSD $119', false], [ssd, 'WD Black SN850X 2TB SSD $118', false], [ssd, 'Samsung 990 PRO with heatsink 1TB $89', false],
  [pan, 'Lodge 10.25" Cast Iron Skillet $14.90', true], [pan, 'Lodge 12" Cast Iron Skillet $19.90', false], [pan, 'Lodge Cast Iron Dutch Oven 6-Qt $49', false], [pan, 'Cuisinart 10.25" Skillet $20', false],
  [mouse, 'Logitech G502 HERO Wired Gaming Mouse $29.99', true], [mouse, 'Logitech G305 Lightspeed Mouse $29', false], [mouse, 'Logitech MX Master 3S $79', false],
  [chair, 'Razer Iskur V2 X Gaming Chair $199', true], [chair, 'Razer Basilisk V3 Mouse $39', false], [chair, 'Secretlab Titan Evo chair $449', false],
  [kindle, 'Kindle Paperwhite 16GB $119.99 at Amazon', true], [kindle, 'Funda para Kindle Paperwhite $9', false], [kindle, 'Kindle Unlimited 3 months $0.99', false], [kindle, 'Kindle Paperwhite 32GB Signature Edition $149', false]
]
describe('is this deal about that product?', () => { for (const [product, deal, yes] of pairs) it(`${yes ? 'yes' : 'no '} ${deal}`, () => assert.equal(match(product, deal) >= SURE, yes, String(match(product, deal)))) })

describe('memory', () => {
  const seen = (price, more = {}) => ({ kind: 'list', store: 'www.amazon.com', items: [{ asin: 'B000000001', title: 'A', price, currency: 'USD', image: '', ...more }] })
  it('keeps one price per visit and never forgets the old ones', () => {
    let items = keep({}, seen(50), {}, now - 9 * DAY)
    items = keep(items, seen(50), {}, now - 9 * DAY + 1000)
    items = keep(items, seen(40), {}, now)
    assert.deepEqual(items.B000000001.offers['www.amazon.com'].history.map(h => h[1]), [50, 40])
  })
  it('a product out of the list is not kept unless the person follows it', () => {
    const p = { kind: 'product', asin: 'B000000002', store: 'www.amazon.es', title: 'B', image: '', price: 10, currency: 'EUR', coupon: 1, delivery: null }
    assert.deepEqual(keep({}, p, { EUR: 0.9 }, now), {})
    const items = keep({ B000000002: follow(p, now) }, p, { EUR: 0.9 }, now)
    assert.equal(items.B000000002.offers['www.amazon.es'].history[0][1], 10)
  })
  it('finds the cheapest place and the target', () => {
    const history = flat(200)
    const item = { asin: 'B000000003', title: 'C', home: 'www.amazon.com', added: now, target: 170, offers: { 'www.amazon.com': { store: 'www.amazon.com', price: 200, currency: 'USD', pounds: 1, when: now, history }, 'www.amazon.es': { store: 'www.amazon.es', price: 120, currency: 'EUR', when: now, history: [], delivery: { cost: 12, currency: 'EUR', taxes: true, to: 'Panamá' } } } }
    const j = judge(item, { EUR: 0.8 }, settings, [], now)
    assert.equal(j.best.store, 'www.amazon.es'); assert.equal(j.best.cost.total, 165); assert.ok(j.saves > 80 && j.reached)
  })
})

describe('feeds', () => {
  const xml = `<rss><channel><title>x</title><item><title><![CDATA[Sony WH-1000XM5 &amp; more $1,228.50 + Free Shipping]]></title><link>https://slickdeals.net/f/1?a=1&amp;b=2</link><pubDate>Sat, 26 Dec 2026 10:00:00 +0000</pubDate></item><item><title>Bad &lt;img src=x onerror=alert(1)&gt; 49,99€</title><link>https://x.test/2</link></item><item><title>Evil</title><link>javascript:alert(1)</link></item></channel></rss>`
  it('reads titles, links and prices, and drops odd links', () => {
    const l = readFeed(xml, 'slickdeals')
    assert.equal(l.length, 2)
    assert.deepEqual([l[0].title, l[0].price, l[0].url, l[0].free], ['Sony WH-1000XM5 & more $1,228.50 + Free Shipping', 1228.5, 'https://slickdeals.net/f/1?a=1&b=2', true])
    assert.equal(l[1].price, 49.99)
  })
  it('numbers of every country', () => { for (const [s, n] of [['1,234.56', 1234.56], ['1.234,56', 1234.56], ['1,234', 1234], ['49,9', 49.9], ['4.299', 4299], ['12', 12]]) assert.equal(toNumber(s), n) })
})
