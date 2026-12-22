# diegoechevarria.es

Portfolio of Diego Echevarría, email designer. A 3D arc of email designs built
with Three.js, GSAP and Lenis, bundled with Vite and published on GitHub Pages.
Browsers without WebGL get a flat carousel instead (`src/flat.js`).

## Develop

```bash
npm install
npm run dev
```

## Add or change an email

1. Put the exported designs (PNG or JPG, any height) in a folder and run
   `python3 scripts/prepare-images.py <folder>` (needs `pip install pillow`).
   It writes `<slug>.webp`, `<slug>-cover.webp` and `<slug>-tex.webp` to
   `public/work/`.
2. Add `{ slug, title, brand, type, description }` to `src/projects.js`.
   The order of that list is the order of the carousel.

## Publish

Every push to `main` builds the site and deploys it with
`.github/workflows/deploy.yml`. In the repository settings, under
Pages → Build and deployment, the source must be **GitHub Actions**.
The custom domain is kept by `public/CNAME`.
