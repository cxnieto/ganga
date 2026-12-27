# Ganga

A Chrome extension that tells you whether the discounts on your Amazon list are real, and what each product costs once it is in Panama.

![Ganga with its example products](docs/list.png)

A crossed-out price proves nothing. Ganga keeps the price every time you open a product or your list, and compares today with what the thing really cost before.

| It says | When |
| --- | --- |
| Real deal | At least 12% under the median of the last 90 days, and as low as it has ever been |
| Good price | At least 7% under that median |
| Inflated discount | It announces 10% or more, but it costs what it always does |
| Raised to be cut | It went up in the last three weeks and came back to where it was |
| Looks like a deal | No history yet, but it is well under Amazon's own "typical price" |
| I do not know yet | Fewer than 4 days of prices, or less than two weeks |

It also:

- adds up the price at home: straight from Amazon when the page says so, or through a Miami mailbox (Florida tax, freight per pound, and Panama's duty and ITBMS over $100). Every rate can be changed;
- compares the same product on nine Amazon stores, when you press the button;
- looks for your products in the public feeds of Slickdeals, DealNews, PromoDescuentos, Chollometro, HotUKDeals and mydealz;
- tells you when something really drops, or reaches your price.

English and Spanish. No account, no server, no affiliate links. Your list stays in your browser.

## Install

1. Download this repository.
2. In `chrome://extensions`, turn on **Developer mode** and press **Load unpacked**.
3. Choose the `extension` folder, open your Amazon list and scroll to the end.

## How it reads Amazon

Amazon does not allow robots, so there is none. Ganga reads only the pages you open. Comparing opens one tab per store for one product, because you asked, and closes it once read. This also means that prices do not refresh by themselves: open your list to bring them up to date.

## What to know

- The page reader was tested on invented pages with Amazon's structure, **not on the live site**. If Amazon has changed something, the extension says that it could not read the price instead of guessing.
- History starts the day you install it. Until then, each product links to CamelCamelCamel and Keepa.
- Taxes are an estimate. The duty depends on the product.
- Matching deals to products prefers to miss one over naming the wrong one. On 25 titles written for the test and not used to tune it, it got 21 right, missed 3 and named 1 wrong.

## Develop

```
npm ci
npm test       # the rules: deals, costs, matching, feeds
npm run e2e    # the real extension in Chrome, against a local server
```

MIT. The Archivo font is under the SIL Open Font License.
