# Shopify size picker

A size grid with a size guide for Shopify Online Store 2.0 themes. Plain Liquid, CSS and a small custom element, with no
libraries.

| Desktop | Phone |
| --- | --- |
| ![Size picker on a desktop screen](docs/screenshots/desktop.jpg) | <img src="docs/screenshots/phone.jpg" alt="Size picker on a phone" width="260"> |

![Size guide pop-up](docs/screenshots/size-guide.jpg)

The product in the demo is made up. This is a standalone version of a feature built for a client's theme; the client's
name, data and images are not included.

## What it does

- Sizes in a five-column grid, with the chosen size solid black.
- A sold-out size gets a diagonal line. It stays selectable, so a store can offer a restock alert.
- Sold-out state follows the other options: a size can be out in one colour and in stock in another.
- "Size guide" opens a chart in a native `<dialog>`.
- Radio buttons underneath, so the keyboard works as expected. Screen readers hear "Sold out", and the chosen size stays
  marked in high-contrast mode.

## Try the demo

Open `index.html` in a browser. No build step.

## Use it in a theme

1. Copy `assets/` and `snippets/` into the theme, and add the keys in `locales/en.default.json` to the theme's locale.
   Check `snippets/icon.liquid` first: many themes already have one.
2. Render it in the product section:

   ```liquid
   {% render 'variant-picker', product: product, section_id: section.id %}
   ```

3. Give the add-to-cart form `data-product-form="{{ section.id }}"` so it receives the chosen variant id.

The grid applies to an option named **Size**; **Color** or **Colour** shows swatches.

### Size guide data

Create a metaobject definition `size_guide` with the fields `title` (text), `table` (JSON), `image` (file) and `note`
(multi-line text). Link an entry through a `custom.size_guide` metafield on a product or a collection. The table can be
written as:

```json
[{ "size": "7", "cm": 56 }, { "size": "7 1/8", "cm": 57 }]
```

## Tests

```
node --test tests/*.test.mjs
```

Icon paths are from [Lucide](https://lucide.dev) (ISC licence).
