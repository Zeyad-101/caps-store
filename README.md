# Shopify store theme — case study

A custom Shopify Online Store 2.0 theme for a headwear and accessories shop, written in Liquid, CSS and plain Web
Components. No jQuery, no framework, no slider library.

The code is in [theme/](theme/), with the client's name, logo, contact details, policies and store content replaced by
placeholders. The screenshots show the theme with a made-up brand, made-up product names and prices, and drawn images in
place of the client's.

## Screenshots

| Page | Desktop | Phone |
| --- | --- | --- |
| Home | <img src="screenshots/home-desktop.jpg" alt="Home page on a desktop screen" width="520"> | <img src="screenshots/home-phone.jpg" alt="Home page on a phone" width="180"> |
| Collection | <img src="screenshots/collection-desktop.jpg" alt="Collection page on a desktop screen" width="520"> | <img src="screenshots/collection-phone.jpg" alt="Collection page on a phone" width="180"> |
| Product | <img src="screenshots/product-desktop.jpg" alt="Product page on a desktop screen" width="520"> | <img src="screenshots/product-phone.jpg" alt="Product page on a phone" width="180"> |
| Cart | <img src="screenshots/cart-desktop.jpg" alt="Cart page on a desktop screen" width="520"> | <img src="screenshots/cart-phone.jpg" alt="Cart page on a phone" width="180"> |

## What the theme includes

- **Across the store:** announcement bar, header with mega menu and mobile menu, footer with newsletter sign-up, cart
  drawer, predictive search and a WhatsApp button.
- **Home:** hero, feature strip, category tiles, featured collection, customer reviews and customer videos.
- **Collection:** product grid, tabs, filters, sorting, "load more" and quick view.
- **Product:** gallery, variant picker, size guide, stock status with "notify me", bundle offers, delivery estimate and
  shipping and returns details.
- **Other pages:** search, wishlist, contact, FAQ, blog, collections list, account, gift card, password and 404.

## How it was built

- Text comes from the locale file or from theme editor settings, so the shop owner can change it without touching code.
- Animations use only `transform` and `opacity`, and switch off when the visitor asks for reduced motion.
- Theme check and automated tests ran on every pull request.

## Speed

Measured on the development store:

| Measure | Result |
| --- | --- |
| JavaScript on first load, per page type | 23–33 KB gzipped |
| Largest Contentful Paint, desktop | 0.5–1.0 s |
| Cumulative Layout Shift, desktop | 0.001 |

## One feature in full

[The size picker](size-picker/) is included as a standalone version with a demo you can open in a browser.
