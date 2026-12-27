import { because, dollars, feeds, follow, judge, keep, readFeed, settings as usual, storeNames } from './core.js'
import { speak, t } from './text.js'

const HOUR = 36e5
const load = async () => { const s = await chrome.storage.local.get(['items', 'settings', 'rates', 'deals', 'told', 'lang']); speak(s.lang); return { items: s.items ?? {}, settings: { ...usual, ...s.settings }, rates: s.rates, deals: s.deals?.list ?? [], told: s.told ?? {}, dealsAt: s.deals?.when ?? 0 } }

// Two pages can arrive at once. They wait for each other, so that none erases what the other wrote.
let line = Promise.resolve()
const inLine = f => (line = line.then(f, f))

const NUMBERS = /^www\.amazon\.[a-z.]{2,6}$/
/** What arrives comes from a web page: only what has the expected shape goes in. */
function sound(m) {
  if (!m || !NUMBERS.test(m.store ?? '')) return false
  const asin = a => /^[A-Z0-9]{10}$/.test(a)
  return m.kind === 'list' ? Array.isArray(m.items) && m.items.length < 5000 && m.items.every(i => asin(i.asin) && typeof i.title === 'string') : ['product', 'missing'].includes(m.kind) && asin(m.asin)
}

async function read(seen, tab) {
  const s = await load()
  if (!s.rates) s.rates = await money()
  const items = keep(s.items, seen, s.rates?.rates)
  await chrome.storage.local.set({ items })
  const { visits = {} } = await chrome.storage.session.get('visits')
  if (tab && seen.asin && visits[tab.id] === seen.asin) {
    delete visits[tab.id]
    await chrome.storage.session.set({ visits })
    chrome.tabs.remove(tab.id).catch(() => {})
  }
  if (seen.kind === 'list') { await tell(items, s); return { note: [t.listRead(seen.items.length), seen.more && t.listMore].filter(Boolean).join(' '), open: t.openList } }
  if (seen.kind === 'missing') return null
  const mine = items[seen.asin]
  const j = judge(mine ?? keep({ [seen.asin]: follow(seen) }, seen, s.rates?.rates)[seen.asin], s.rates?.rates, s.settings)
  const o = j.offers.find(x => x.store === seen.store)
  if (mine) await tell({ [seen.asin]: mine }, s)
  if (!seen.out && seen.price === null) return { note: t.cannot, open: t.openList }
  return { is: o.verdict.is, name: t.verdicts[o.verdict.is], why: because(o.verdict), total: o.cost?.total ? `${dollars(o.cost.total)} ${t.home}` : '', way: o.cost?.way ? `${t.ways[o.cost.way]}${o.cost.guess ? `, ${t.guess}` : ''}` : '', follow: mine ? null : t.follow, mine: mine ? t.following : null, open: t.openList }
}

async function money() {
  try {
    const r = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,GBP,MXN,CAD,BRL', { signal: AbortSignal.timeout(15000) })
    const j = await r.json()
    const rates = { date: String(j.date), when: Date.now(), rates: Object.fromEntries(Object.entries(j.rates).filter(([, v]) => v > 0)) }
    await chrome.storage.local.set({ rates })
    return rates
  } catch { return (await chrome.storage.local.get('rates')).rates }
}

async function sites() {
  const s = await load()
  const failed = []
  const lists = await Promise.all(s.settings.feeds.filter(f => feeds[f]).map(async id => {
    try {
      const r = await fetch(feeds[id].url, { signal: AbortSignal.timeout(20000), credentials: 'omit' })
      if (!r.ok) throw new Error(r.status)
      const list = readFeed(await r.text(), id)
      if (!list.length) throw new Error('empty')
      return list
    } catch { failed.push(id); return s.deals.filter(d => d.feed === id) }
  }))
  const fresh = new Map([...s.deals.filter(d => Date.now() - d.when < 14 * 24 * HOUR && s.settings.feeds.includes(d.feed)), ...lists.flat()].map(d => [d.url, d]))
  await chrome.storage.local.set({ deals: { list: [...fresh.values()].sort((a, b) => b.when - a.when).slice(0, 1500), when: Date.now(), failed } })
  await tell(s.items, await load())
}

/** One notice for each thing worth it, and never twice for the same price. */
async function tell(items, s) {
  if (!s.settings.notify) return
  const told = { ...(await chrome.storage.local.get('told')).told }
  let sent = 0
  for (const item of Object.values(items)) {
    if (item.sample) continue
    const j = judge(item, s.rates?.rates, s.settings, s.deals)
    const deal = j.deals.find(d => d.usd && j.home?.cost?.net && d.usd < j.home.cost.net * 0.97)
    const news = j.reached ? [`t${j.best.cost.total}`, t.alert(t.reached, dollars(j.best.cost.total))] : ['real'].includes(j.verdict.is) && j.home.cost?.total ? [`r${j.home.cost.net}`, t.alert(t.verdicts.real, dollars(j.home.cost.total))] : deal ? [`d${deal.url}`, `${t.dealAlert(feeds[deal.feed].name)}: ${deal.title}`] : null
    if (!news || told[item.asin] === news[0] || sent >= 3) continue
    told[item.asin] = news[0]
    sent++
    chrome.notifications.create(item.asin, { type: 'basic', iconUrl: 'icon.png', title: item.title.slice(0, 80), message: news[1].slice(0, 200) })
  }
  if (sent) await chrome.storage.local.set({ told })
}

/** Opens the product in the other stores because the person pressed the button, reads each one and closes it. */
async function compare(asin) {
  const s = await load()
  const item = s.items[asin]
  if (!item) return
  const { visits = {} } = await chrome.storage.session.get('visits')
  for (const store of s.settings.stores.filter(x => storeNames[x]).slice(0, 5)) {
    const tab = await chrome.tabs.create({ url: `https://${store}/dp/${asin}`, active: false })
    visits[tab.id] = asin
  }
  await chrome.storage.session.set({ visits })
}

const page = () => chrome.runtime.getURL('list.html')
async function openPage() {
  const { list } = await chrome.storage.session.get('list')
  if (list) try { const tab = await chrome.tabs.update(list, { active: true }); await chrome.windows.update(tab.windowId, { focused: true }); return } catch { /* it was closed */ }
  const tab = await chrome.tabs.create({ url: page() })
  await chrome.storage.session.set({ list: tab.id })
}

chrome.action.onClicked.addListener(openPage)
chrome.notifications.onClicked.addListener(id => { chrome.notifications.clear(id); void openPage() })
chrome.runtime.onInstalled.addListener(() => { chrome.alarms.create('sites', { periodInMinutes: 60, delayInMinutes: 1 }); chrome.alarms.create('money', { periodInMinutes: 720 }); void money() })
chrome.alarms.onAlarm.addListener(a => { void (a.name === 'sites' ? inLine(sites) : money()) })
chrome.runtime.onMessage.addListener((m, sender, answer) => {
  if (sender.id !== chrome.runtime.id) return
  const own = sender.url?.startsWith(chrome.runtime.getURL(''))
  const job = m.do === 'seen' && sound(m.seen) ? () => read(m.seen, sender.tab) : m.do === 'follow' && sound(m.seen) && m.seen.kind === 'product' ? async () => { const { items } = await load(); await chrome.storage.local.set({ items: { ...items, [m.seen.asin]: items[m.seen.asin] ?? follow(m.seen) } }); return read(m.seen, sender.tab) } : m.do === 'open' ? openPage : own && m.do === 'compare' ? () => compare(m.asin) : own && m.do === 'sites' ? sites : own && m.do === 'money' ? money : null
  if (!job) return
  inLine(job).then(answer, () => answer(null))
  return true
})
