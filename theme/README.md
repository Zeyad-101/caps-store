# Theme code

The full Shopify theme, with the client's name, logo, contact details, policies and store content replaced by
placeholders.

| Folder | What is in it |
| --- | --- |
| `sections/`, `snippets/`, `layout/` | Liquid |
| `assets/` | CSS, JavaScript (Web Components) and fonts |
| `templates/`, `config/`, `locales/` | Page layouts, theme settings and all text |
| `tests/` | Unit tests for the JavaScript and settings |

## Run it

```
shopify theme check
node --test tests/theme/*.test.mjs
shopify theme dev --store your-store.myshopify.com
```

A new store starts empty: add your own products, collections, menus and images in the Shopify admin.

Fonts: Archivo and Outfit, both under the SIL Open Font License.
