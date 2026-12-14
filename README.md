# Markdown Studio

[![Deploy with OpenShip](https://openship.io/deploy.svg)](https://openship.io/deploy?repo=b3duZXIvcmVwbw)

<a href="https://www.aihonestybadge.com" target="_blank" rel="noopener"><img src="https://www.aihonestybadge.com/badges/ai-generated-small.svg" alt="AI Generated" height="20"></a>

> This content has been generated with the assistance of AI. We kindly ask that anyone who feels uncomfortable with AI or its users to please refrain from engaging. Thank you for your understanding.

A Markdown ⇄ visual editor. Write in a rich editor or in Markdown, and the two stay in step. It runs as a Progressive Web App, so you can install it and use it offline.

## Features

- **Visual**, **Markdown** and **Split** views.
- A menu bar with File, Edit, Format, Insert and View menus, and a toolbar for bold, italic, strikethrough, headings, quotes, lists, code, links and dividers.
- Open and save `.md` files, or copy the Markdown to the clipboard.
- Drag a `.md` or `.txt` file onto the page to open it.
- Your draft is saved in the browser automatically. Nothing is sent to a server.
- Light, dark and automatic modes, plus eight colour palettes (Default, Nord, Solarized, Gruvbox, Dracula, Monokai, Sepia and High contrast), built with Bootstrap 5.3.3. Dracula and Monokai are dark only, and Sepia is light only.
- Optional line numbers in the Markdown pane (View menu).
- Installable, and works offline after the first visit.

## Structure

- `public/` contains the app: `index.html`, `app.js`, `styles.css`, `themes.css`, `theme-init.js`, `sw.js`, `manifest.webmanifest` and `favicon.svg`.
- `Dockerfile` builds the Nginx Alpine image with health checks and safe file permissions.
- `docker-compose.yml` runs the container with a read-only root filesystem and log rotation.
- `nginx.conf` sets gzip, security headers, a Content Security Policy that allows only the jsDelivr CDN, service worker and manifest handling, and SPA fallback routing.
- `.env.example` provides optional environment variables such as `HOST_PORT`.

## Run locally

```bash
docker compose up -d --build
```

Open `http://localhost:8080` in your browser, or check the health endpoint at `http://localhost:8080/health`.

## Customise port

Copy `.env.example` to `.env` and change `HOST_PORT` if port `8080` is already in use:

```bash
cp .env.example .env
```

## Install as an app

Browsers only install apps and run them offline on a secure connection. Use HTTPS on your server, or `localhost` while testing. Then open **File > Install app**, or use your browser's "Install app" option.

## Stop locally

```bash
docker compose down
```

## Customise content

Edit the files inside `public/`, then rebuild the image:

```bash
docker compose up -d --build
```

When you change any file in `public/`, also bump `CACHE_NAME` in `public/sw.js` (for example, `md-studio-v5`). This tells visitors' browsers to fetch the new files.

## Notes

- Libraries are loaded from jsDelivr with pinned versions: Bootstrap 5.3.3, Bootstrap Icons 1.13.1, marked 15.0.12, DOMPurify 3.2.4, Turndown 7.2.0 and turndown-plugin-gfm 1.0.2.
- Converting between the two formats can tidy the Markdown style. For example, `*italic*` becomes `_italic_`, and list markers become `-`. The content stays the same.
- Typing Markdown symbols such as `#` in the visual editor does not convert them yet. Use the toolbar, or switch to the Markdown view.
