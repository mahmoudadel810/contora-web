# Contora Web

The web client of Contora, a multi-tenant document management system. It is an Angular 22 application built with standalone components, signals, zoneless change detection and Angular Material.

It talks to the Contora API, which lives in a separate repository.

## Features

- Sign-in, sign-up, invitations and session management
- A visual content-type builder with drag and drop
- Folder tree, record pages with version history, compare and restore
- Search with highlighting, saved searches and CSV export
- Comments with mentions and live notifications
- Access management, shared links and an audit log for admins
- An AI assistant panel and AI-assisted metadata entry when the API has AI enabled
- Light and dark themes, responsive down to phone widths

## Requirements

- Node.js 22+
- pnpm 11
- A running Contora API on `http://localhost:3000`

## Getting started

```bash
pnpm install
pnpm start    # http://localhost:4300
```

The dev server proxies `/api` to `http://localhost:3000` (see `proxy.conf.json`).

## Scripts

| Command | Description |
| --- | --- |
| `pnpm start` | Dev server |
| `pnpm build` | Production build in `dist/frontend/browser` |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm lint` | ESLint |
| `pnpm e2e` | Browser tests in `e2e/` (needs the API and the dev server running, and Chrome) |

The browser tests read `E2E_BASE_URL` (default `http://localhost:4300`), `CHROME_PATH` (default `/usr/bin/google-chrome`) and `HEADED=1` to show the browser.

## Docker

The image builds the app and serves it with nginx, which also proxies `/api` to a host named `backend` on port 3000.

```bash
docker build -t contora-web .
docker run -p 8080:80 contora-web
```

## License

[MIT](LICENSE)
