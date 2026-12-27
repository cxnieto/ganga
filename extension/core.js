// The rules: how much something costs at home, and whether a discount is one. No page and no network here.
import { t } from './text.js'

export const DAY = 864e5
export const settings = { rate: 3.5, floridaTax: 7, itbms: 7, duty: 10, free: 100, pounds: 2, stores: ['www.amazon.com', 'www.amazon.com.mx', 'www.amazon.es', 'www.amazon.de'], feeds: ['slickdeals', 'dealnews', 'promodescuentos', 'chollometro'], notify: true }
export const storeNames = { 'www.amazon.com': 'Amazon US', 'www.amazon.com.mx': 'Amazon MX', 'www.amazon.ca': 'Amazon CA', 'www.amazon.es': 'Amazon ES', 'www.amazon.de': 'Amazon DE', 'www.amazon.co.uk': 'Amazon UK', 'www.amazon.fr': 'Amazon FR', 'www.amazon.it': 'Amazon IT', 'www.amazon.com.br': 'Amazon BR' }
export const feeds = {
  slickdeals: { name: 'Slickdeals', url: 'https://feeds.feedburner.com/SlickdealsnetFP?format=xml', currency: 'USD', country: 'US' }, dealnews: { name: 'DealNews', url: 'https://feeds.feedburner.com/dealnews', currency: 'USD', country: 'US' },
  promodescuentos: { name: 'PromoDescuentos', url: 'https://www.promodescuentos.com/rss/hot', currency: 'MXN', country: 'MX' }, chollometro: { name: 'Chollometro', url: 'https://www.chollometro.com/rss/hot', currency: 'EUR', country: 'ES' },
  hotukdeals: { name: 'HotUKDeals', url: 'https://www.hotukdeals.com/rss/hot', currency: 'GBP', country: 'UK' }, mydealz: { name: 'mydealz', url: 'https://www.mydealz.de/rss/hot', currency: 'EUR', country: 'DE' }
}

const round = n => Math.round(n * 100) / 100
/** `rates` says how much of each currency one dollar buys. */
export const usd = (n, currency, rates) => (n === null || n === undefined ? null : currency === 'USD' ? round(n) : rates?.[currency] ? round(n / rates[currency]) : null)

function customs(value, s) {
  if (value <= s.free) return 0
  const duty = value * (s.duty / 100)
  return duty + (value + duty) * (s.itbms / 100)
}

/** What it costs once it is in Panama: straight from Amazon when it says so, or through a mailbox in Miami. */
export function landed(offer, rates, s) {
  const price = usd(offer.price, offer.currency, rates)
  if (price === null) return null
  const net = round(price - (usd(offer.coupon ?? 0, offer.currency, rates) ?? 0))
  const ways = []
  const d = offer.delivery
  if (d && d.cost !== null && d.cost !== undefined && /panam/i.test(d.to ?? '')) {
    const send = usd(d.cost, d.currency, rates) ?? 0
    const tax = d.taxes ? 0 : customs(net + send, s)
    ways.push({ way: 'direct', total: round(net + send + tax), parts: [['item', net], ['shipping', send], ['customs', round(tax)]], guess: !d.taxes && tax > 0 })
  }
  if (offer.store === 'www.amazon.com') {
    const pounds = Math.max(1, Math.ceil(offer.pounds ?? s.pounds))
    const florida = net * (s.floridaTax / 100), freight = pounds * s.rate, tax = customs(net + freight, s)
    ways.push({ way: 'mailbox', total: round(net + florida + freight + tax), parts: [['item', net], ['florida', round(florida)], ['freight', round(freight)], ['customs', round(tax)]], pounds, guess: !offer.pounds || tax > 0 })
  }
  ways.sort((a, b) => a.total - b.total)
  return { net, ...ways[0], ways }
}

export const median = l => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

/** One price per day, the lowest that was seen. */
export function days(history) {
  const by = new Map()
  for (const [when, price] of history) { const d = Math.floor(when / DAY); by.set(d, Math.min(by.get(d) ?? Infinity, price)) }
  return [...by].sort((a, b) => a[0] - b[0])
}

/**
 * Says if a discount is one. `history` holds [time, dollars] of the same store, with coupons already taken off.
 * A crossed-out price proves nothing by itself: what counts is what the thing really cost before.
 */
export function verdict({ price, reference, history = [], out }, now = Date.now()) {
  if (out || price === null || price === undefined) return { is: 'out', off: 0 }
  const claimed = reference ? 1 - price / reference.price : 0
  const today = Math.floor(now / DAY)
  const past = days(history).filter(([d]) => d < today && d >= today - 180)
  const recent = past.filter(([d]) => d >= today - 90).map(([, p]) => p)
  const span = past.length ? today - past[0][0] : 0
  if (recent.length >= 4 && span >= 14) {
    const usual = median(recent), least = Math.min(...past.map(([, p]) => p)), off = 1 - price / usual
    // The oldest trick: up a few weeks before, and then "down" to where it was.
    const before = past.filter(([d]) => d < today - 21).map(([, p]) => p)
    const lately = past.filter(([d]) => d >= today - 21).map(([, p]) => p)
    if (before.length >= 2 && lately.length && Math.max(...lately) > median(before) * 1.08 && price >= median(before) * 0.97 && price < Math.max(...lately) * 0.97) return { is: 'raised', off: round(1 - price / median(before)), usual: round(median(before)), least, claimed: round(claimed) }
    const facts = { off: round(off), usual: round(usual), least, claimed: round(claimed), days: span }
    if (off >= 0.12 && price <= least * 1.03) return { is: 'real', ...facts }
    if (off >= 0.07) return { is: 'good', ...facts }
    if (claimed >= 0.1) return { is: 'fake', ...facts }
    if (off <= -0.07) return { is: 'high', ...facts }
    return { is: 'usual', ...facts }
  }
  // Amazon works out the "typical price" from what people paid in 90 days. The list price is only what the maker suggests.
  if (reference?.kind === 'typical' && claimed >= 0.12) return { is: 'likely', off: round(claimed), usual: round(reference.price), claimed: round(claimed) }
  return { is: 'new', off: 0, claimed: round(claimed), seen: past.length, days: span }
}

// Deals from other sites

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€', pound: '£' }
const plain = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ' ').replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, parseInt(e[1] === 'x' ? e.slice(2) : e.slice(1), e[1] === 'x' ? 16 : 10) || 32)) : entities[e.toLowerCase()] ?? m)).replace(/\s+/g, ' ').trim()

export function readFeed(xml, id) {
  const feed = feeds[id]
  return [...xml.matchAll(/<item\b[\s\S]*?<\/item>/g)].slice(0, 120).flatMap(([item]) => {
    const get = tag => plain(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(item)?.[1] ?? '')
    const title = get('title').slice(0, 240)
    let url
    try { url = new URL(get('link') || get('guid')) } catch { return [] }
    if (!title || url.protocol !== 'https:') return []
    const price = /(?:US|MX)?([$€£])\s?(\d[\d.,]*\d|\d)|(\d[\d.,]*\d|\d)\s?(€|£)/.exec(title)
    return [{ feed: id, title, url: url.href, when: Date.parse(get('pubDate')) || Date.now(), price: price ? toNumber(price[2] ?? price[3]) : null, currency: feed.currency, free: /free s(?:hipping|\/h)|env[ií]o gratis/i.test(title) }]
  })
}
export function toNumber(s) {
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','))
  if (last < 0) return Number(s)
  const after = s.length - last - 1
  return Number(after === 3 || s.split(s[last]).length > 2 ? s.replace(/[.,]/g, '') : `${s.slice(0, last).replace(/[.,]/g, '')}.${s.slice(last + 1)}`)
}

const common = new Set('the a an and or for with of in on to by from new set pack pcs piece de del la el los las y o para con sin en un una por color size black white blue red green gray grey silver pink negro blanco azul rojo verde gris amazon walmart target ebay best buy shipping free envio gratis off save deal oferta only solo prime members select edition edicion model modelo inch inches pulgadas wireless inalambrico portable'.split(' '))
const extras = /\b(case|cover|sleeve|skin|strap|band|protector|screen protector|stand|mount|holder|controller|mando|adapter|charger|cable|replacement|refill|parts?|kit for|compatible|funda|carcasa|correa|soporte|cargador|repuesto|adaptador|para el|refurbished|renewed|reacondicionad\w+|used|usado)\b/
const fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const units = 'tb|gb|mb|inch|in|"|mm|oz|ml|l|mah|hz|quart|qt'
const thousands = s => fold(s).replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
const words = s => thousands(s).replace(new RegExp(`(\\d)\\s?-?(${units})(?![a-z])`, 'g'), (_, n, u) => `${n}${short[u] ?? u} `).replace(/[^a-z0-9.+-]+/g, ' ').split(' ').map(w => w.replace(/^[.+-]+|[.-]+$/g, '')).filter(w => (w.length > 1 || /\d/.test(w)) && !common.has(w))
const short = { inch: 'in', '"': 'in', quart: 'qt' }
const measures = s => [...thousands(s).matchAll(new RegExp(`(\\d+(?:\\.\\d+)?)\\s?-?(${units})(?![a-z])`, 'g'))].map(m => [short[m[2]] ?? m[2], Number(m[1])])
const joined = w => w.replace(/[^a-z0-9]/g, '')
const isSize = w => new RegExp(`^\\d+(${units}|w|k|p|pc|pcs|ct|pack)$`).test(joined(w))
/** Codes such as wh-1000xm5 or b650e say more than any other word. */
const isCode = w => /\d/.test(w) && /[a-z]/.test(w) && joined(w).length >= 4 && !isSize(w)
/** What the thing is, which one seller writes and the next one does not. */
const kinds = new Set('system console headphones headset audifonos auriculares tablet phone laptop monitor charger device watch smartwatch reloj gps nvme ssd ram kit drone bulb bulbs smart led mouse keyboard teclado wired bluetooth gaming desktop processor cpu 4k qhd uhd'.split(' '))
/** One of these more or less and it is another model. */
const models = new Set('pro max plus ultra mini lite air fe se xl slim signature digital oled earbuds'.split(' '))

/** From 0 to 1, how sure it is that a deal is about this product and not about its case or its older brother. */
export function match(product, deal) {
  const cut = deal.search(/[$€£]\s?\d/)
  const said = (cut > 14 ? deal.slice(0, cut) : deal).replace(/\+\s*$/, ' plus')
  const [a, b] = [words(product), words(said)]
  const first = product.split(/\s[–—|-]\s|[,(|]|\swith\s|\scon\s/i)[0]
  if (!a.length || !b.length || (extras.test(fold(said)) && !extras.test(fold(product))) || (extras.test(fold(first)) && !extras.test(fold(said)))) return 0
  const [ours, his] = [measures(product), measures(said)]
  for (const unit of new Set(his.map(m => m[0]))) if (ours.some(m => m[0] === unit) && !his.some(([u, n]) => u === unit && ours.some(m => m[0] === u && m[1] === n))) return 0
  const mine = new Set(a.map(joined)), theirs = new Set(b.map(joined))
  const known = w => mine.has(joined(w)) || kinds.has(w) || isSize(w) 
  const whole = joined(fold(said))
  const codes = [...new Set(a.slice(1).filter(isCode).map(joined))]
  const hit = codes.some(c => theirs.has(c) || (c.length >= 6 && whole.includes(c)))
  // Another code of the same family is another product: XM4 is not XM5.
  if (!hit && b.filter(isCode).map(joined).some(o => codes.some(c => o.slice(0, 3) === c.slice(0, 3)))) return 0
  // A listing starts with the maker and the name. After the first pause comes the description.
  const head = words(first)
  const name = (head.length > 1 ? head : a).filter(w => !kinds.has(w) && !isSize(w)).slice(0, 6).map(joined)
  if (!name.length) return 0
  const maker = theirs.has(name[0])
  if (hit) return maker ? 0.95 : 0.75
  if (b.some(w => models.has(w) && !mine.has(w))) return 0
  // Mini 3 is not Mini 4. Years say nothing.
  if (b.some(w => /^\d[\d.]*s?$/.test(w) && !/^20\d\d$/.test(w) && !mine.has(joined(w)))) return 0
  // The maker, the name and the number have to be there. Without the maker, the rest has to open the title.
  if (!name.slice(1, 3).every(w => theirs.has(w)) || (!maker && (name.length < 3 || joined(b[0]) !== name[1]))) return 0
  // Something else named first means that ours is only what it goes with, like a game for a console.
  if (maker && b.slice(0, b.findIndex(w => joined(w) === name[0])).some(w => !known(w))) return 0
  const missing = name.filter((w, i) => i && !theirs.has(w))
  if (name.slice(0, 4).some(w => /^\d+$/.test(w) && !theirs.has(w)) || (missing.length && b.some(w => !known(w)))) return 0
  return maker ? 0.9 : 0.7
}
export const SURE = 0.6

// The memory of what was seen

export function keep(items, seen, rates, now = Date.now()) {
  const next = { ...items }
  if (seen.kind === 'list') {
    for (const i of seen.items) {
      const old = next[i.asin]
      const price = usd(i.price, i.currency, rates)
      const offer = old?.offers?.[seen.store]
      next[i.asin] = {
        added: now, ...old, asin: i.asin, title: i.title, image: i.image || old?.image || '', listed: true, home: old?.home ?? seen.store,
        offers: { ...old?.offers, [seen.store]: { ...offer, store: seen.store, price: i.price, currency: i.currency, coupon: offer?.price === i.price ? offer?.coupon ?? 0 : 0, reference: offer?.price === i.price ? offer?.reference ?? null : null, out: i.price === null, when: now, history: add(offer?.history, i.price === null ? null : price - (offer?.price === i.price ? usd(offer?.coupon ?? 0, i.currency, rates) ?? 0 : 0), now) } }
      }
    }
    return next
  }
  const old = next[seen.asin]
  if (!old) return next
  const { kind, asin, title, image, brand, ...offer } = seen
  if (kind === 'missing') { next[asin] = { ...old, offers: { ...old.offers, [seen.store]: { store: seen.store, missing: true, when: now, history: old.offers?.[seen.store]?.history ?? [] } } }; return next }
  const net = usd(offer.price, offer.currency, rates)
  next[asin] = {
    ...old, title: old.title || title, image: image || old.image, brand: brand || old.brand, pounds: offer.pounds ?? old.pounds,
    offers: { ...old.offers, [seen.store]: { ...offer, pounds: offer.pounds ?? old.pounds ?? null, when: now, history: add(old.offers?.[seen.store]?.history, net === null ? null : round(net - (usd(offer.coupon, offer.currency, rates) ?? 0)), now) } }
  }
  return next
}
export const follow = (seen, now = Date.now()) => ({ asin: seen.asin, title: seen.title, image: seen.image, brand: seen.brand, listed: false, home: seen.store, added: now, offers: {} })
function add(history = [], price, now) {
  if (price === null) return history
  const last = history.at(-1)
  if (last && last[1] === price && now - last[0] < DAY / 2) return history
  return [...history, [now, price]].slice(-400)
}

/** Everything the page needs to say about a product. */
export function judge(item, rates, s, deals = [], now = Date.now()) {
  const offers = Object.values(item.offers ?? {}).filter(o => !o.missing).map(o => {
    const cost = landed({ ...o, pounds: o.pounds ?? item.pounds }, rates, s)
    const reference = o.reference && { ...o.reference, price: usd(o.reference.price, o.currency, rates) }
    return { ...o, cost, verdict: verdict({ price: cost?.net ?? null, reference: reference?.price ? reference : null, history: o.history, out: o.out }, now) }
  })
  const home = offers.find(o => o.store === item.home) ?? offers[0]
  const ready = offers.filter(o => o.cost?.total && now - o.when < 7 * DAY && !o.out).sort((a, b) => a.cost.total - b.cost.total)
  const found = deals.map(d => ({ ...d, score: match(`${item.title}`, d.title), usd: usd(d.price, d.currency, rates) })).filter(d => d.score >= SURE && now - d.when < 14 * DAY).sort((a, b) => (a.usd ?? Infinity) - (b.usd ?? Infinity))
  const best = ready[0]
  return { item, offers, home, best, deals: found, saves: best && home?.cost?.total && best.store !== home.store ? round(home.cost.total - best.cost.total) : 0, reached: !!(item.target && best && best.cost.total <= item.target), verdict: home?.verdict ?? { is: 'new', off: 0 } }
}

export const dollars = n => (n === null || n === undefined ? '' : `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`)

/** Why, in one sentence. */
export function because(v) {
  const p = Math.round(Math.abs(v.off) * 100), c = Math.round((v.claimed ?? 0) * 100)
  return t.because[v.is]({ p, c, usual: dollars(v.usual), least: dollars(v.least), days: v.days, seen: v.seen })
}
