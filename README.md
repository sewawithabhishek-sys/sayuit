# Saryu IT Private Limited — company website

**Official website:** [Saryu IT Private Limited](https://www.saryuit.com/) — software development and IT services based in Chas, Bokaro, Jharkhand, India.

For local business solutions, see [Software development in Bokaro & Chas](https://www.saryuit.com/software-development-bokaro).

A responsive React + Vite marketing website with eight public routes, an original CSS 3D visual system, and an enquiry brief builder. No contact-form backend, external image dependencies or third-party font requests. Optional Google Analytics runs only after visitor consent. Basic browser-only activity history is enabled by default, without a popup; visitors can disable it in the footer.

## Run locally

Node.js 20 or newer is required.

```sh
npm install
npm run dev
```

Open the URL shown by Vite. For a production build:

```sh
npm run build
npm run preview
```

## Pages

- `/` — landing page and animated CSS 3D engineering platform
- `/services` — six service capabilities
- `/software-development-bokaro` — software development for Bokaro and Chas businesses
- `/case-studies` — illustrative software case studies
- `/products` — six planned product concepts, with category filters
- `/approach` — five-step delivery process
- `/about` — company mission, values and direction
- `/contact` — project enquiry form, copy/save brief and FAQ
- Unrecognized paths — custom 404 page

## Contact configuration

The form does not transmit or store data on a server. Preparing an enquiry saves a local-only snapshot on the visitor's device; draft autosave requires the visitor to opt in. Without a configured mailbox, it validates inputs and lets a visitor copy or save their project brief. To enable email drafts, copy `.env.example` to `.env.local` and set `VITE_CONTACT_EMAIL` to a verified public enquiries mailbox, then rebuild. This opens the visitor's own email client; it is not a backend delivery service. For true submissions, integrate a secure server endpoint with validation and spam protection. Never put secrets in `VITE_*` variables.

## Browser-local data (future backend migration)

- Storage key: `saryu:local:v1` (schemaVersion 1), implemented in `src/browserStore.js`.
- `preferences`: `rememberDraft` and `activity` (`allowed`, `denied`); absent and legacy `unset` values default to `allowed`, while explicit `denied` is always respected.
- `draft`: optional `updatedAt` (epoch milliseconds) and `fields` (name, email, company, service, budget, details).
- `enquiries`: up to 20 explicit local preparations with `id`, `createdAt`, `source`, `deliveryStatus: local_only` and `fields`. Identical submissions are deduplicated.
- `activity`: up to 150 local-only events with `id`, `createdAt`, `type` and allowlisted page path only. No raw query strings, form contents, IP addresses, keystrokes or fingerprinting.
- Records expire after 30 days; expired records are filtered when read and pruned on a later visit. Visitors can disable draft storage, disable and clear activity, or clear all local records using the footer controls. Clearing all data also disables activity recording until the visitor enables it again.
- Storage is origin/device/browser-specific; no central collection is possible until a visitor returns and explicitly agrees to send eligible records to a future backend. Never silently upload historical data. The future server should validate records, deduplicate IDs, limit requests and use an appropriate privacy notice and retention policy.
- Run `npm test` for storage helper tests.

## Vercel (when you are ready)

Import this GitHub repository from the Vercel dashboard, choose Vite, use `npm run build` with `dist` as the output directory, optionally configure `VITE_CONTACT_EMAIL`, and deploy. The included `vercel.json` supports direct visits and refreshes on the SPA routes. The production website is deployed via Vercel at the official domain above.

## Content and branding notes

- **Saryu IT Private Limited** is the incorporated company. Its registered address and CIN are published on the official website.
- The product cards represent concepts, not claims of available products. Update statuses when products launch.
- The geometric logo is an original working brand mark, intended for review. Replace it and the favicon if an official logo is available.
- No fabricated customer names, ratings, revenue numbers or certifications are included.

Key files: `src/App.jsx` (pages, routes, and content), `src/styles.css` (design system and responsive layout), `src/main.jsx` (React entry), `public/favicon.svg` (brand mark).
