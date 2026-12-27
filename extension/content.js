// Reads this page when it is ready and shows what Ganga thinks of it. The box lives apart, so neither styles the other.
(() => {
  let last = '', box, timer
  const ask = m => { try { return chrome.runtime.sendMessage(m) } catch { return Promise.resolve(null) } }
  const colors = { real: ['#0b7a3b', '#fff'], good: ['#0b7a3b', '#fff'], likely: ['#d9f2e2', '#0a4a26'], usual: ['#ececec', '#222'], high: ['#ececec', '#222'], fake: ['#d3121d', '#fff'], raised: ['#d3121d', '#fff'], new: ['#ececec', '#222'], out: ['#ececec', '#222'] }

  function show(r, seen) {
    if (!r) return
    if (!box?.isConnected) {
      box = document.createElement('div')
      box.id = 'ganga-box'
      box.attachShadow({ mode: 'open' })
      document.documentElement.append(box)
    }
    const make = (tag, text, props = {}) => { const e = document.createElement(tag); if (text) e.textContent = text; Object.assign(e, props); return e }
    const style = make('style', `:host{all:initial;position:fixed;right:18px;bottom:18px;z-index:2147483000}div{width:300px;padding:14px 16px;border-radius:12px;background:#fff;color:#111;font:15px/1.4 system-ui,sans-serif;box-shadow:0 6px 30px #0005;border-top:6px solid #ffd60a}b{display:inline-block;padding:3px 10px;border-radius:5px;font-size:15px}p{margin:8px 0 0}strong{display:block;margin-top:9px;font-size:20px;line-height:1.2}small{color:#555;font-size:13.5px}button{margin:11px 14px 0 0;padding:0;border:0;background:none;color:#0b57d0;font:inherit;font-weight:600;text-decoration:underline;cursor:pointer}button.x{position:absolute;right:12px;top:14px;margin:0;color:#555;text-decoration:none;font-size:18px;line-height:1}:focus-visible{outline:3px solid #0b57d0;outline-offset:2px}`)
    const card = make('div')
    card.setAttribute('role', 'status')
    if (r.is) { const tag = make('b', r.name); [tag.style.background, tag.style.color] = colors[r.is]; card.append(tag, make('p', r.why)); if (r.total) card.append(make('strong', r.total), make('small', r.way)) } else card.append(make('p', r.note))
    if (r.mine) card.append(make('p', r.mine))
    if (r.follow) card.append(make('button', r.follow, { onclick: async () => show(await ask({ do: 'follow', seen }), seen) }))
    card.append(make('button', r.open, { onclick: () => ask({ do: 'open' }) }), make('button', '×', { className: 'x', ariaLabel: 'Ganga ×', onclick: () => { box.remove(); box = { isConnected: true, shadowRoot: { replaceChildren() {} } } } }))
    box.shadowRoot.replaceChildren(style, card)
  }

  async function look() {
    const seen = GangaRead.page(document, location.href)
    if (!seen) return
    const mark = JSON.stringify(seen.kind === 'list' ? seen.items.map(i => [i.asin, i.price]) : [seen.asin, seen.price, seen.coupon, seen.delivery, seen.reference])
    if (mark === last || (seen.kind === 'list' && !seen.items.length)) return
    last = mark
    show(await ask({ do: 'seen', seen }), seen)
  }
  // Amazon fills the page little by little, and changes it when another color or size is chosen.
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(look, 900) }).observe(document.body, { childList: true, subtree: true })
  void look()
})()
