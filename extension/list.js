import { because, dollars, feeds, judge, settings as usual, storeNames } from './core.js'
import { example } from './example.js'
import { lang, speak, t } from './text.js'

const $ = s => document.querySelector(s)
const DAY = 864e5
const store = chrome.storage.local
const send = m => chrome.runtime.sendMessage(m)
let data = {}, tab = 'all', open = new Set(), undo

/** Text goes in as text. Titles come from web pages. */
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false || v === null) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k === 'class') e.className = v
    else if (k in e && typeof v !== 'string') e[k] = v
    else e.setAttribute(k, v === true ? '' : v)
  }
  e.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== false && k !== ''))
  return e
}
const button = (text, onclick, cls = 'plain', more = {}) => el('button', { type: 'button', class: cls, onclick, ...more }, text)
const say = (text, action) => { const p = $('#live'); p.replaceChildren(text, action ? button(action[0], () => { p.className = ''; action[1]() }, 'link') : ''); p.className = 'show'; clearTimeout(say.timer); say.timer = setTimeout(() => { p.className = '' }, 7000) }

async function load() {
  const s = await store.get(['items', 'settings', 'rates', 'deals', 'lang', 'sample'])
  speak(s.lang)
  document.documentElement.lang = lang
  const sample = s.sample ? example(Date.now()) : null
  data = { items: { ...s.items, ...sample?.items }, settings: { ...usual, ...s.settings }, rates: s.rates, sample: !!sample, deals: [...(s.deals?.list ?? []), ...(sample?.deals ?? [])], failed: s.deals?.failed ?? [] }
  if (sample && !data.rates) data.rates = { date: '', rates: { EUR: 0.88, MXN: 18, GBP: 0.75, CAD: 1.38, BRL: 5.4 } }
  data.list = Object.values(data.items).map(i => judge(i, data.rates?.rates, data.settings, data.deals.filter(d => !!d.sample === !!i.sample)))
}
const change = async (asin, patch) => { const { items = {} } = await store.get('items'); if (items[asin]) await store.set({ items: { ...items, [asin]: { ...items[asin], ...patch } } }) }

const rank = { real: 0, likely: 1, good: 2, fake: 4, raised: 4, high: 5, usual: 6, new: 7, out: 8 }
const isDeal = j => ['real', 'good', 'likely'].includes(j.verdict.is) || j.reached
const isFake = j => ['fake', 'raised'].includes(j.verdict.is)

function draw() {
  const { list } = data
  const deals = list.filter(isDeal), fakes = list.filter(isFake), real = list.filter(j => j.verdict.is === 'real').length
  $('#top').replaceChildren(
    el('div', { class: 'brand' }, el('img', { src: 'icon.png', alt: '', width: '34', height: '34' }), el('strong', {}, 'Ganga'), el('span', { class: 'gap' }), list.length > 0 && button(t.refresh, () => window.open('https://www.amazon.com/hz/wishlist/ls', '_blank', 'noopener'), 'link', { title: t.refreshNote }), button(t.settings, settings, 'link'), button(t.lang, async () => { await store.set({ lang: lang === 'es' ? 'en' : 'es' }) }, 'link')),
    el('h1', {}, !list.length ? t.title : real ? t.someReal(real) : deals.length ? t.someGood(deals.length) : t.none),
    list.length > 0 && el('p', {}, [t.products(list.length), fakes.length > 0 && t.someFake(fakes.length)].filter(Boolean).join(', ') + '.') || '')
  if (!list.length) return start()
  const seen = list.filter(j => (tab === 'real' ? isDeal(j) : tab === 'fakes' ? isFake(j) : tab === 'deals' ? j.deals.length : true)).sort((a, b) => Number(b.reached) - Number(a.reached) || rank[a.verdict.is] - rank[b.verdict.is] || b.verdict.off - a.verdict.off || b.item.added - a.item.added)
  $('#main').replaceChildren(
    data.sample && el('p', { class: 'example' }, t.exampleNote, ' ', button(t.exampleEnd, () => store.set({ sample: false }), 'link')) || '',
    el('nav', {}, [['all', t.all, list.length], ['real', t.real, deals.length], ['fakes', t.fakes, fakes.length], ['deals', t.deals, list.filter(j => j.deals.length).length]].map(([k, n, c]) => el('button', { type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k; draw() } }, `${n} `, el('span', {}, String(c))))),
    el('ul', { class: 'items' }, seen.map(row)),
    el('p', { class: 'foot' }, !data.rates && `${t.noRates} `, data.rates?.date && `${t.rates(data.rates.date)}. `, data.failed.length > 0 && `${t.feedFail(data.failed.map(f => feeds[f]?.name).join(', '))}. `, t.privacy))
}

function start() {
  $('#main').replaceChildren(el('section', { class: 'start' }, el('div', {}, el('h2', {}, t.startTitle), el('ol', {}, t.startSteps.map(s => el('li', {}, s))), el('p', {}, el('a', { class: 'big', href: 'https://www.amazon.com/hz/wishlist/ls', target: '_blank', rel: 'noreferrer' }, t.openAmazon), button(t.example, () => store.set({ sample: true }), 'link'))), el('div', { class: 'how' }, el('h2', {}, t.howTitle), el('p', {}, t.how), el('p', {}, t.privacy))))
}

function graph(j) {
  const h = j.home?.history ?? []
  if (h.length < 2) return ''
  const [w, tall] = [230, 56]
  const from = h[0][0], to = Math.max(Date.now(), h.at(-1)[0]), prices = h.map(p => p[1]), low = Math.min(...prices), high = Math.max(...prices)
  const x = d => 3 + ((d - from) / (to - from || 1)) * (w - 10), y = p => 6 + (1 - (p - low) / (high - low || 1)) * (tall - 12)
  let d = `M${x(h[0][0])} ${y(h[0][1])}`
  for (let i = 1; i < h.length; i++) d += `H${x(h[i][0]).toFixed(1)}V${y(h[i][1]).toFixed(1)}`
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${w} ${tall}`, role: 'img', 'aria-label': `${t.graph}: ${dollars(low)} – ${dollars(high)}` })) svg.setAttribute(k, v)
  const line = document.createElementNS(NS, 'path'); line.setAttribute('d', d)
  const dot = document.createElementNS(NS, 'circle'); for (const [k, v] of Object.entries({ cx: x(h.at(-1)[0]), cy: y(h.at(-1)[1]), r: 4 })) dot.setAttribute(k, v)
  svg.append(line, dot)
  return el('div', { class: 'graph' }, svg, el('span', {}, `${dollars(low)}${high > low ? ` – ${dollars(high)}` : ''}`))
}

function row(j) {
  const { item, home, verdict: v } = j
  const age = home ? Math.floor((Date.now() - home.when) / DAY) : 0
  const wide = open.has(item.asin)
  const deal = j.deals[0]
  return el('li', { class: `item ${v.is}`, 'data-asin': item.asin },
    item.image ? el('img', { src: item.image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : el('span', { class: 'blank' }),
    el('div', { class: 'what' }, el('span', { class: 'sticker' }, j.reached ? t.reached : t.verdicts[v.is]), el('h2', {}, el('a', { href: `https://${item.home}/dp/${item.asin}`, target: '_blank', rel: 'noreferrer' }, item.title)), el('p', {}, because(v)),
      j.saves > 1 && el('p', { class: 'tip' }, t.cheaper(storeNames[j.best.store], dollars(j.saves))), deal && el('p', { class: 'tip' }, `${t.dealAlert(feeds[deal.feed].name)}: `, el('a', { href: deal.url, target: '_blank', rel: 'noreferrer' }, deal.usd ? dollars(deal.usd) : deal.title))),
    graph(j) || el('span', {}),
    el('div', { class: 'price' }, home?.cost ? el('b', {}, dollars(home.cost.net)) : null, home?.cost && home.reference && el('s', {}, `${dollars(j.home.reference.price)}`), home?.cost?.total ? el('span', {}, `${dollars(home.cost.total)} ${t.home}`) : home?.cost && el('span', {}, t.noHome), el('small', {}, age > 0 ? t.stale(age) : home?.cost ? t.today : ''), button(wide ? t.less : t.more, () => { wide ? open.delete(item.asin) : open.add(item.asin); draw() }, 'link', { 'aria-expanded': String(wide), 'aria-label': `${wide ? t.less : t.more}: ${item.title}` })),
    wide && details(j))
}

function details(j) {
  const { item } = j
  const sample = item.sample
  const by = new Map(j.offers.map(o => [o.store, o]))
  const stores = [...new Set([item.home, ...data.settings.stores, ...by.keys()])].filter(s => storeNames[s])
  const target = el('input', { type: 'number', min: '1', step: '0.01', value: item.target ? String(item.target) : '', 'aria-label': t.target, onchange: () => change(item.asin, { target: Number(target.value) || null }) })
  const q = encodeURIComponent(item.title.split(/[,(|]/)[0].split(' ').slice(0, 8).join(' '))
  return el('div', { class: 'details' },
    el('section', {}, el('h3', {}, t.stores), el('ul', { class: 'stores' }, stores.map(s => {
      const o = by.get(s), c = o?.cost, missing = item.offers?.[s]?.missing
      return el('li', { class: j.best?.store === s ? 'best' : '' }, el('a', { href: `https://${s}/dp/${item.asin}`, target: '_blank', rel: 'noreferrer' }, storeNames[s]), !c ? el('span', {}, missing ? t.missing : o?.out ? t.verdicts.out : t.unread) : c.total ? el('details', {}, el('summary', {}, el('b', {}, dollars(c.total)), ` ${t.ways[c.way]}${c.guess ? `, ${t.guess}` : ''}`), el('dl', {}, c.parts.filter(([, n]) => n > 0).map(([k, n]) => el('div', {}, el('dt', {}, t.parts[k], k === 'freight' && ` (${t.pounds(c.pounds)})`), el('dd', {}, dollars(n)))))) : el('span', {}, el('b', {}, dollars(c.net)), ` ${t.noPanama}`))
    })), !sample && el('p', {}, button(t.compare, () => send({ do: 'compare', asin: item.asin })), el('small', {}, t.compareNote(Math.min(5, data.settings.stores.length))))),
    el('section', {}, el('h3', {}, t.deals), j.deals.length ? el('ul', { class: 'found' }, j.deals.slice(0, 6).map(d => el('li', {}, el('a', { href: d.url, target: '_blank', rel: 'noreferrer' }, d.title), el('small', {}, `${feeds[d.feed].name}, ${new Date(d.when).toLocaleDateString(lang)}`)))) : el('p', {}, t.noDeals),
      el('p', { class: 'links' }, `${t.elsewhere} `, [['Google Shopping', `https://www.google.com/search?tbm=shop&q=${q}`], ['eBay', `https://www.ebay.com/sch/i.html?_nkw=${q}`], ['Best Buy', `https://www.bestbuy.com/site/searchpage.jsp?st=${q}`], ['Walmart', `https://www.walmart.com/search?q=${q}`]].map(([n, u], i) => [i ? ', ' : '', el('a', { href: u, target: '_blank', rel: 'noreferrer' }, n)])),
      !sample && el('p', { class: 'links' }, `${t.history}: `, el('a', { href: `https://camelcamelcamel.com/product/${item.asin}`, target: '_blank', rel: 'noreferrer' }, 'CamelCamelCamel'), ', ', el('a', { href: `https://keepa.com/#!product/1-${item.asin}`, target: '_blank', rel: 'noreferrer' }, 'Keepa'))),
    el('section', {}, el('h3', {}, t.target), el('label', { class: 'target' }, '$', target), el('small', {}, t.targetNote), !sample && el('p', {}, button(t.remove, async () => {
      const { items } = await store.get('items'); undo = items[item.asin]; delete items[item.asin]; await store.set({ items })
      say(t.removed, [t.undo, async () => { const { items: now } = await store.get('items'); await store.set({ items: { ...now, [undo.asin]: undo } }) }])
    }, 'link'))))
}

function settings() {
  const s = data.settings, dialog = $('#dialog')
  const number = (k, label, max) => el('label', {}, label, el('input', { type: 'number', name: k, min: '0', max: String(max), step: '0.01', value: String(s[k]), required: true }))
  const pick = (k, id, label) => el('label', { class: 'check' }, el('input', { type: 'checkbox', name: k, value: id, checked: s[k].includes(id) }), label)
  const file = el('input', { type: 'file', accept: '.json', hidden: true, onchange: async () => { try { const d = JSON.parse(await file.files[0].text()); if (d.ganga !== 1 || typeof d.items !== 'object' || !Object.entries(d.items).every(([k, v]) => /^[A-Z0-9]{10}$/.test(k) && v.asin === k && typeof v.title === 'string')) throw 0; await store.set({ items: d.items, settings: { ...usual, ...d.settings } }); dialog.close() } catch { say(t.badCopy) } } })
  const form = el('form', { onsubmit: async e => {
    e.preventDefault()
    const f = new FormData(form)
    const next = { ...s, stores: f.getAll('stores'), feeds: f.getAll('feeds'), notify: f.has('notify') }
    for (const k of ['rate', 'floridaTax', 'pounds', 'free', 'duty', 'itbms']) next[k] = Number(f.get(k))
    dialog.close()
    await store.set({ settings: next })
    void send({ do: 'sites' })
  } },
  el('fieldset', {}, el('legend', {}, t.mailbox), number('rate', t.rate, 100), number('floridaTax', t.florida, 30), number('pounds', t.pounds2, 200)), el('fieldset', {}, el('legend', {}, t.taxes), number('free', t.free, 10000), number('duty', t.duty, 100), number('itbms', t.itbms, 30), el('p', {}, t.taxNote)),
  el('fieldset', { class: 'picks' }, el('legend', {}, t.which), Object.entries(storeNames).map(([id, n]) => pick('stores', id, n))), el('fieldset', { class: 'picks' }, el('legend', {}, t.sites), Object.entries(feeds).map(([id, f]) => pick('feeds', id, `${f.name} (${f.country})`))),
  el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'notify', checked: s.notify }), t.notify),
  el('div', { class: 'ends' }, el('button', { class: 'big' }, t.save), button(t.export, async () => { const { items = {}, settings: set } = await store.get(['items', 'settings']); const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ ganga: 1, items, settings: set })], { type: 'application/json' })), download: 'ganga.json' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }, 'link'), button(t.import, () => file.click(), 'link'), file, button(t.erase, e => { e.target.replaceWith(el('span', { class: 'sure' }, `${t.eraseSure} `, button(t.yes, async () => { await store.clear(); dialog.close() }, 'link'), ' ', button(t.no, () => { dialog.close(); settings() }, 'link'))) }, 'link')))
  dialog.replaceChildren(el('div', {}, el('header', {}, el('h2', {}, t.settings), button('×', () => dialog.close(), 'x', { 'aria-label': t.close })), form))
  if (!dialog.open) dialog.showModal()
}

const refresh = async () => { await load(); const y = scrollY; const at = document.activeElement?.closest?.('[data-asin]')?.dataset.asin; draw(); scrollTo(0, y); if (at) document.querySelector(`[data-asin="${CSS.escape(at)}"] button`)?.focus({ preventScroll: true }) }
let soon
store.onChanged.addListener(() => { clearTimeout(soon); soon = setTimeout(refresh, 120) })
$('#dialog').addEventListener('pointerdown', e => { if (e.target === $('#dialog')) $('#dialog').close() })
await refresh()
if (!data.rates) void send({ do: 'money' })
const { deals } = await store.get('deals')
if (!deals || Date.now() - deals.when > 36e5) void send({ do: 'sites' })
