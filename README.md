# ACTR

**Adaptive Curvature & Texture Reconstruction** is a deterministic, non-AI image upscaling and enhancement engine. It uses pixel resampling, local structure analysis, edge-guided sampling, conservative self-similarity patch residual transfer, bilateral denoising and unsharp masking. It does not load neural networks or call external AI services.

## Project layout

- `apps/web` — React + Vite website deployed to Cloudflare Pages.
- `apps/api` — unauthenticated REST API deployed to Cloudflare Workers.
- `packages/engine` — shared TypeScript reconstruction engine used by the browser worker and API Worker.
- `.github/workflows/ci-deploy.yml` — checks the project and deploys both Cloudflare products from `main`.

## Website

The website processes the selected image locally in a dedicated browser Web Worker. The original file is converted to PNG in the browser, and the shared ACTR engine processes RGBA pixels locally. Uploads are not sent to a server by the website workspace and are not stored by ACTR. This keeps the interactive editor usable even when the Cloudflare Worker plan has a low per-request CPU allowance.

Supported browser inputs depend on the browser's image decoder and include PNG, JPEG, WebP and AVIF. Input images are capped at 10 MB and 4 megapixels. Enhanced outputs are capped at 8 megapixels.

## Public API

No account, session, bearer token or API key is required.

Base path: `https://<deployed-worker-host>/api/v1`

### `POST /enhance`

Accepts either:

1. `multipart/form-data` containing an `image` file and an optional `settings` JSON field; or
2. a raw `image/png` request body using default settings.

The API currently accepts 8-bit RGB or RGBA, non-interlaced PNG files. The browser workspace converts common browser-supported image formats to PNG before processing.

Example:

```bash
curl -X POST "$ACTR_API_BASE/enhance" \
  -F 'image=@source.png' \
  -F 'settings={"scale":2,"denoise":0.12,"detailStrength":0.12,"sharpen":0.22}' \
  --output enhanced.png
```

### Read endpoints

- `GET /health`
- `GET /limits`
- `GET /usage`
- `GET /algorithms`

### Rate limiting

The API is limited per client IP using a Durable Object and an atomic storage transaction:

- 10 requests per rolling second.
- 300 requests per rolling minute.
- 5,000 requests per UTC day.

Responses include `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, and `Retry-After` when rejected. `429` is returned when a limit is exceeded. If the rate limiter cannot be reached, the API fails closed with `503`.

The client IP is read from Cloudflare's `CF-Connecting-IP` header, not from an arbitrary `X-Forwarded-For` value. Visitors behind the same public NAT address share a rate limit.

## Local development

Requirements: Node.js 22 or later and npm.

```bash
npm install --no-audit --no-fund
npm run dev:api
```

In a second terminal:

```bash
npm run dev:web
```

Vite proxies `/api/v1` requests to the local Worker at `http://127.0.0.1:8787`.

## Checks

```bash
npm run typecheck
npm test
npm run build:web
```

## Cloudflare deployment

The GitHub Actions workflow deploys:

- Worker name: `actr-api`
- Pages project: `actr`

Add these repository Actions secrets in GitHub:

1. `CLOUDFLARE_API_TOKEN` — a token with permission to edit Workers and Pages for the target account.
2. `CLOUDFLARE_ACCOUNT_ID` — the target Cloudflare account ID.

The workflow deploys the Worker first, reads its `workers.dev` URL from Wrangler output, injects that URL into the Pages build as `VITE_API_BASE_URL`, creates the Pages project if it does not exist, and deploys the frontend.

Cloudflare Pages Git/CI deployment and Workers deployment are supported by Cloudflare's documented Wrangler workflow. A live deployment cannot complete until valid Cloudflare credentials are configured in the repository. Do not commit API tokens to source control.

### Workers plan note

The website's main enhancement path runs inside the visitor's browser. The public API runs the same reconstruction code on Cloudflare Workers. Image decoding, resampling and patch matching are CPU-intensive: Cloudflare documents a 10 ms CPU allowance per invocation on Workers Free, compared with a 30-second default on Workers Paid. Useful server-side API processing may therefore require Workers Paid or smaller input images. The project does not claim that arbitrary large images will complete within the Free CPU limit.

## Algorithm notes and limitations

- Lanczos-3 is used for high-quality base resampling.
- A local structure map guides edge-aware interpolation.
- Self-similarity searches for matching patches within the same source image and can transfer conservative high-frequency residuals. It can create plausible repeated texture; it cannot verify the original appearance of missing content.
- Bilateral filtering reduces noise while preserving larger boundaries.
- Unsharp masking adds local edge contrast and can create halos if set too high.

ACTR is a conventional image-processing system, not a neural super-resolution model. Evaluate its output against known high-resolution references before making claims about recovery quality.