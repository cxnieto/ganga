// Reads the Amazon page that the person has open. It never opens or asks for another one.
globalThis.GangaRead = (() => {
  const stores = {
    'www.amazon.com': 'USD', 'www.amazon.com.mx': 'MXN', 'www.amazon.ca': 'CAD', 'www.amazon.es': 'EUR', 'www.amazon.de': 'EUR', 'www.amazon.co.uk': 'GBP', 'www.amazon.fr': 'EUR', 'www.amazon.it': 'EUR', 'www.amazon.com.br': 'BRL'
  }
  const clean = s => (s ?? '').replace(/[\u200e\u200f]/g, '').replace(/\s+/g, ' ').trim()

  /** '1.234,56 €', 'US$1,234.56', '£12' and '1 234,56 €' are all numbers. */
  function number(text) {
    const m = clean(text).match(/\d[\d.,\s'’]*/)
    if (!m) return null
    let s = m[0].replace(/[\s'’]/g, '').replace(/[.,]$/, '')
    const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','))
    if (last >= 0) {
      const mark = s[last], after = s.length - last - 1
      const many = s.split(mark).length > 2
      // Three digits after the only mark are thousands: 1,234 and 1.234.
      s = many || after === 3 ? s.replace(/[.,]/g, '') : `${s.slice(0, last).replace(/[.,]/g, '')}.${s.slice(last + 1)}`
    }
    const n = Number(s)
    return Number.isFinite(n) && n > 0 ? n : null
  }

  /** The sign on the page wins over the usual currency of the store: Amazon can show another one. */
  function currency(text, usual) {
    const s = clean(text)
    const found = [[/US\$|USD/, 'USD'], [/MX\$|MXN/, 'MXN'], [/CA\$|CAD|CDN\$/, 'CAD'], [/R\$|BRL/, 'BRL'], [/€|EUR/, 'EUR'], [/£|GBP/, 'GBP'], [/PAB|B\/\./, 'USD']].find(([r]) => r.test(s))
    return found ? found[1] : usual
  }

  const text = (root, ...where) => { for (const w of where) for (const e of root.querySelectorAll(w)) { const s = clean(e.textContent); if (s) return s } return '' }
  function priceIn(box) {
    if (!box) return ''
    const off = clean(box.querySelector('.a-offscreen')?.textContent)
    if (/\d/.test(off)) return off
    const whole = clean(box.querySelector('.a-price-whole')?.textContent).replace(/[.,]$/, '')
    if (!whole) return /\d/.test(box.textContent) ? clean(box.textContent) : ''
    const cents = clean(box.querySelector('.a-price-fraction')?.textContent)
    return `${clean(box.querySelector('.a-price-symbol')?.textContent)}${whole}${cents ? `.${cents}` : ''}`
  }

  const asinIn = url => /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?#]|$)/.exec(url)?.[1] ?? null

  const PRICE = ['#corePriceDisplay_desktop_feature_div .priceToPay', '#corePriceDisplay_mobile_feature_div .priceToPay', '#corePrice_feature_div .a-price:not(.a-text-price)', '#corePrice_desktop .a-price:not(.a-text-price)', '#apex_desktop .a-price:not(.a-text-price)', '#tp_price_block_total_price_ww', '#price_inside_buybox', '#priceblock_dealprice', '#priceblock_ourprice', '#kindle-price', '#buybox .a-price:not(.a-text-price)']
  const kindOf = label => (/typical|t[ií]pico|habitual|üblich/i.test(label) ? 'typical' : /\bwas\b|antes|anterior|bisher|ancien/i.test(label) ? 'was' : 'list')

  function weight(doc) {
    const rows = [...doc.querySelectorAll('#productDetails_feature_div tr, #prodDetails tr, #detailBullets_feature_div li, #productOverview_feature_div tr, #technicalSpecifications_feature_div tr')].map(e => clean(e.textContent))
    const named = rows.find(r => /weight|peso|gewicht|poids/i.test(r) && !/capacity|maximum|recommend|m[aá]ximo|soporta|limit/i.test(r)) ?? rows.find(r => /dimensions|dimensiones|abmessungen/i.test(r))
    const m = named?.match(/([\d.,]+)\s*(pounds?|lbs?|libras?|ounces?|oz|onzas?|kilograms?|kilogramos?|kg|grams?|gramos?|gramm|grammes|g)\b/i)
    if (!m) return null
    const unit = m[2].toLowerCase()
    // 2.205 pounds is a little more than two, not two thousand. Only grams come in thousands.
    const n = /^g/.test(unit) ? number(m[1]) : Number(m[1].replace(/[.,]$/, '').replace(',', '.'))
    if (!n) return null
    const pounds = /^(ou|oz|on)/.test(unit) ? n / 16 : /^k/.test(unit) ? n * 2.20462 : /^g/.test(unit) ? n / 453.592 : n
    return Math.round(pounds * 100) / 100
  }

  /** What Amazon says it costs to send it to the address of the person, with the import charges that it adds. */
  function delivery(doc, usual) {
    const all = ['#amazonGlobal_feature_div', '#deliveryBlockMessage', '#mir-layout-DELIVERY_BLOCK', '#price-shipping-message', '#exports_desktop_qualifiedBuybox_tlc_feature_div', '#desktop_qualifiedBuyBox'].map(s => clean(doc.querySelector(s)?.textContent)).filter(Boolean)
    const to = clean(doc.querySelector('#glow-ingress-line2')?.textContent) || clean(doc.querySelector('#contextualIngressPtLabel_deliveryShortLine')?.textContent)
    for (const s of all) {
      const paid = s.match(/((?:US|MX|CA|R)?[$€£]\s?[\d.,]+|[\d.,]+\s?€)\s*(?:de\s+)?(?:shipping|env[ií]o|versand|livraison)(?<rest>[^.]{0,60})/i)
      if (paid) return { cost: number(paid[1]), currency: currency(paid[1], usual), taxes: /import/i.test(paid.groups.rest) || /no import (?:fees|charges)/i.test(s), to }
      if (/free (?:delivery|shipping)|env[ií]o gratis|entrega gratis|kostenlose lieferung|livraison gratuite/i.test(s)) return { cost: 0, currency: usual, taxes: /no import|incl[^.]*import/i.test(s), to }
      if (/(?:cannot|does not|can't) (?:be shipped|ship|deliver)|no (?:se env[ií]a|puede enviarse|es posible enviar)/i.test(s)) return { cost: null, blocked: true, to }
    }
    return { cost: null, to }
  }

  function coupon(doc, price) {
    const s = [...doc.querySelectorAll('[id^="couponText"], #vpcButton, #promoPriceBlockMessage_feature_div label, .couponLabelText')].map(e => clean(e.textContent)).find(x => /\d/.test(x) && /coupon|cup[oó]n|save|ahorra|gutschein/i.test(x))
    if (!s) return 0
    const part = s.match(/(\d{1,2})\s?%/)
    if (part) return Math.round(price * Number(part[1])) / 100
    const n = number(s.match(/[$€£]\s?[\d.,]+|[\d.,]+\s?€/)?.[0])
    return n && n < price ? n : 0
  }

  function product(doc, url) {
    const { hostname: store } = new URL(url)
    const asin = asinIn(url) ?? doc.querySelector('input#ASIN')?.value
    if (!asin || !stores[store]) return null
    const title = text(doc, '#productTitle', '#title')
    if (!title) return { kind: 'missing', asin, store }
    const usual = stores[store]
    let shown = ''
    for (const s of PRICE) { shown = priceIn(doc.querySelector(s)); if (shown) break }
    const price = number(shown)
    const stock = text(doc, '#availability', '#outOfStock')
    const out = /unavailable|no disponible|out of stock|agotado|nicht verfügbar|indisponible/i.test(stock)
    const basis = [...doc.querySelectorAll('.basisPrice, #listPrice, .priceBlockStrikePriceString')].map(e => ({ label: clean(e.textContent), price: number(priceIn(e)) })).find(b => b.price)
    const maker = clean(doc.querySelector('#bylineInfo')?.textContent).replace(/^(visit the|visita la|brand:|marca:|besuche den|marke:)\s*/i, '').replace(/\s*(store|tienda de|tienda|shop)\s*$/i, '')
    return {
      kind: 'product', asin, store, title: title.slice(0, 300), image: doc.querySelector('#landingImage, #imgBlkFront')?.src?.replace(/^data:.*/, '') || '', brand: maker.slice(0, 60),
      price: out ? null : price, currency: currency(shown, usual), out, reference: basis && price && basis.price > price ? { price: basis.price, kind: kindOf(basis.label) } : null,
      coupon: price ? coupon(doc, price) : 0, delivery: delivery(doc, usual), pounds: weight(doc), seller: text(doc, '#sellerProfileTriggerId', '#merchantInfoFeature_feature_div .offer-display-feature-text-message', '#merchant-info a').slice(0, 80)
    }
  }

  function list(doc, url) {
    const { hostname: store } = new URL(url)
    if (!stores[store] || !/\/(?:hz\/wishlist|registry\/wishlist|gp\/registry)/.test(url)) return null
    const seen = new Map()
    for (const li of doc.querySelectorAll('li[data-itemid], [data-itemid][data-id]')) {
      const link = li.querySelector('a[id^="itemName_"], h2 a, h3 a')
      const asin = /ASIN:([A-Z0-9]{10})/.exec(li.getAttribute('data-reposition-action-params') ?? '')?.[1] ?? asinIn(new URL(link?.getAttribute('href') ?? '/', url).href)
      const title = clean(link?.getAttribute('title') || link?.textContent)
      if (!asin || !title) continue
      const shown = priceIn(li.querySelector('[id^="itemPrice_"], .a-price:not(.a-text-price)'))
      const given = Number(li.getAttribute('data-price'))
      const price = number(shown) ?? (Number.isFinite(given) && given > 0 ? given : null)
      seen.set(asin, { asin, title: title.slice(0, 300), price, currency: currency(shown, stores[store]), image: li.querySelector('img')?.src ?? '' })
    }
    const more = !doc.querySelector('#endOfListMarker') && !!doc.querySelector('#showMoreUrl, .wl-see-more, [name="showMoreUrl"]')
    return { kind: 'list', store, items: [...seen.values()], more }
  }

  const page = (doc, url) => list(doc, url) ?? (asinIn(url) ? product(doc, url) : null)
  return { page, product, list, number, currency, stores, PRICE }
})()
