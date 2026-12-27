# ACTR — Adaptive Computational Texture Reconstruction

ACTR is an account-free, non-AI image enhancement project. It combines adaptive resampling, local edge analysis, self-similarity patch residual transfer, denoising and sharpening. It does not use machine-learning models or external image APIs.

> **Honest limitation:** ACTR can recover some information that remains in an image and synthesize plausible texture from recurring patterns in that image. It cannot know details that were never captured. Reconstructed texture is not guaranteed to match the original scene.

## Repository layout

- `apps/web` — React + TypeScript website, local enhancement workspace, before/after comparison, API docs and public usage page.
- `apps/api` — Cloudflare Worker REST API and SQLite-backed Durable Object rate limiter.
- `packages/engine` — shared TypeScript reconstruction and enhancement engine.

## Website processing

The website runs image conversion and enhancement in a dedicated browser Web Worker. Images selected in the website are processed locally and are not uploaded to the API. The workspace accepts common browser image formats (PNG, JPEG, WebP and AVIF, subject to browser decoding support). Current workspace safeguards limit source images to 2 megapixels and output to 8 megapixels.

The engine includes:

- Lanczos-3 resampling with precomputed phase weights.
- Structure-tensor and gradient-based local edge guidance.
- Same-image patch similarity with high-frequency residual transfer for plausible repeated texture reconstruction.
- Linear-light colour interpolation.
- Adaptive bilateral denoising and unsharp masking.
- Output bounds and alpha handling.

## Public API

The unauthenticated API is served at `/api/v1`.

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | API health |
| `GET /limits` | Public request and image limits |
| `GET /usage` | Usage counters for the caller's IP |
| `GET /algorithms` | Available non-AI methods |
| `POST /enhance` | Upload and enhance an image |

`POST /enhance` accepts an `image/png` request body or `multipart/form-data` with an `image` field and optional JSON `settings` field. The API currently accepts non-interlaced 8-bit RGB/RGBA PNG. It returns an enhanced PNG attachment. Current API limits are 10 requests per rolling second per IP, 300 per rolling minute and 5,000 per UTC day. Upload size is capped at 10 MB; input at 4 megapixels and output at 8 megapixels.

Rate limiting runs in a SQLite-backed Cloudflare Durable Object using a per-IP key derived from Cloudflare's `CF-Connecting-IP` header. The API does not trust arbitrary `X-Forwarded-For`. The limit is applied before routing API calls; a limiter error fails closed.

Example:

```bash
curl -X POST 'https://YOUR-WORKER.workers.dev/api/v1/enhance' \
  -H 'Content-Type: image/png' \
  --data-binary @input.png \
  -o enhanced.png
```

Example multipart request:

```bash
curl -X POST 'https://YOUR-WORKER.workers.dev/api/v1/enhance' \
  -F 'image=@input.png' \
  -F 'settings={"scale":2,"sharpen":0.2}' \
  -o enhanced.png
```

## Local development

Requirements: Node.js 22+ and npm.

```bash
npm install
npm run dev:web
```

In another terminal:

```bash
npm run dev:api
```

Checks:

```bash
npm run check
```

## Cloudflare deployment

The GitHub Actions workflow in `.github/workflows/ci-deploy.yml` runs checks, deploys the Worker, then builds and deploys the Pages site. Add these repository Actions secrets:

- `CLOUDFLARE_API_TOKEN` — token with permission to deploy Workers and Pages for the target account.
- `CLOUDFLARE_ACCOUNT_ID` — Cloudflare account ID.

Pushes to `main` trigger deployment automatically after verification passes. The Pages project name is `actr`; the Worker name is `actr-api`.

Cloudflare Workers Free has a very small CPU-time allowance for an individual request. Large server-side enhancement jobs can exceed it; the website's local browser engine does not depend on Worker CPU time. Check the current Cloudflare plan limits before relying on the API for large images.

## Security and privacy

No login, account, API key or subscription is required. The website enhancement path is local-first. API uploads are handled in memory for processing and are not persisted as user files. The API usage endpoint reveals only the caller's own counters.