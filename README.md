{
  "name": "actr-platform",
  "private": true,
  "version": "0.1.0",
  "workspaces": ["apps/web", "apps/api"],
  "scripts": {
    "dev:web": "npm run dev --workspace @actr/web",
    "dev:api": "wrangler dev --config apps/api/wrangler.jsonc",
    "build:web": "npm run build --workspace @actr/web",
    "typecheck": "tsc -p apps/web/tsconfig.json --noEmit && tsc -p apps/api/tsconfig.json --noEmit",
    "test": "vitest run",
    "check": "npm run typecheck && npm test && npm run build:web"
  },
  "devDependencies": {
    "@cloudflare/workers-types": "^4.20261227.0",
    "@types/node": "^22.15.0",
    "@types/react": "^19.1.0",
    "@types/react-dom": "^19.1.0",
    "@vitejs/plugin-react": "^4.4.1",
    "typescript": "^5.8.3",
    "vite": "^6.3.5",
    "vitest": "^3.1.1",
    "wrangler": "^4.55.0"
  }
}