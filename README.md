# Saryu IT — company website

A responsive React + Vite marketing website with six independent routes, an original CSS 3D visual system, and an enquiry brief builder. No backend, tracking scripts, external image dependencies or third-party font requests.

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
- `/products` — six planned product concepts, with category filters
- `/approach` — five-step delivery process
- `/about` — company mission, values and direction
- `/contact` — project enquiry form, copy/save brief and FAQ
- Unrecognized paths — custom 404 page

## Contact configuration

The form does not transmit or store data on a server. Without a configured mailbox, it validates inputs and lets a visitor copy or save their project brief. To enable email drafts, copy `.env.example` to `.env.local` and set `VITE_CONTACT_EMAIL` to a verified public enquiries mailbox, then rebuild. This opens the visitor's own email client; it is not a backend delivery service. For true submissions, integrate a secure server endpoint with validation and spam protection. Never put secrets in `VITE_*` variables.

## Vercel (when you are ready)

Import this GitHub repository from the Vercel dashboard, choose Vite, use `npm run build` with `dist` as the output directory, optionally configure `VITE_CONTACT_EMAIL`, and deploy. The included `vercel.json` supports direct visits and refreshes on the SPA routes. No deployment is performed by the source project.

## Content and branding notes

- The working brand is **Saryu IT**. Add the formal legal company name, verified address, CIN, and other required legal disclosures after incorporation.
- The product cards represent concepts, not claims of available products. Update statuses when products launch.
- The geometric logo is an original working brand mark, intended for review. Replace it and the favicon if an official logo is available.
- No fabricated customer names, ratings, revenue numbers or certifications are included.

Key files: `src/App.jsx` (pages, routes, and content), `src/styles.css` (design system and responsive layout), `src/main.jsx` (React entry), `public/favicon.svg` (brand mark).
