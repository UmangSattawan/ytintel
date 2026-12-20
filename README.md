<div align="center">
  <img src="assets/ytintel-banner.jpg" alt="YTIntel Banner" width="100%" />

  # YTIntel

  **YouTube Channel & Video Intelligence — Zero API Key · Zero Cache**

  [![Live App](https://img.shields.io/badge/Live-ytintel--api.vercel.app-D92D20?style=flat-square)](https://ytintel-api.vercel.app)
  [![MIT License](https://img.shields.io/badge/License-MIT-141413?style=flat-square)](LICENSE)
  [![No API Key](https://img.shields.io/badge/API%20Key-Not%20Required-16A34A?style=flat-square)](#api)

  [**Open App**](https://ytintel-api.vercel.app) · [**How It Works**](#how-it-works) · [**API**](#api) · [**Privacy**](#privacy) · [**License**](#license--credits)
</div>

---

## Features

- **No API Key** — Live public YouTube data via InnerTube (`ANDROID` → `WEB` → `NEXT` → `oEmbed`).
- **Zero Caching** — Client & server caches disabled (`Cache-Control: no-store`); every lookup is fresh.
- **Channel & Video Dossiers** — IST upload schedule, gap timeline, durations, tags, captions, playlists, sections, activities & live comments.
- **Creator SEO Audit** — Built-in title, description, tags, hook & comment sentiment analysis.
- **Material 3 App UI** — Mobile bottom nav, desktop pill nav, `motion/react` transitions & 1-click **Copy API** sheet.

---

## How It Works

<div align="center">
  <img src="assets/ytintel-architecture.jpg" alt="How YTIntel Works" width="100%" />
</div>

---

## API

Base URL: `https://ytintel-api.vercel.app`

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Status check |
| `POST` | `/api/channel/extract` | Channel analytics (`{"input":"@CarryMinati"}`) |
| `POST` | `/api/extract` | Video dossier + comments (`{"url":"..."}`) |
| `POST` | `/api/comments` | Paginated comments (`{"videoId":"..."}`) |
| `POST` | `/api/analyze-video` | Creator SEO & hook audit |
| `GET` | `/api/trending?regionCode=IN` | Trending videos |
| `GET` | `/api/yt/search?q=...&type=video` | Search YouTube |
| `GET` | `/api/yt/playlists?channelId=...` | Channel playlists |
| `GET` | `/api/yt/captions?videoId=...` | Caption tracks |

```bash
curl -X POST "https://ytintel-api.vercel.app/api/channel/extract" \
  -H "Content-Type: application/json" \
  -d '{"input":"@CarryMinati"}'
```

---

## Run Locally

```bash
git clone https://github.com/UmangSattawan/ytintel.git
cd ytintel
pnpm install && pnpm dev
```

*(Optional `.env`: `YOUTUBE_API_KEY`, `GEMINI_API_KEY` — not required.)*

---

## Privacy

No login, no database, no server-side caching, no tracking. Requests fetch public YouTube data on demand. Only theme and recent search labels are saved locally in your browser. Not affiliated with YouTube or Google LLC.

---

## License & Credits

**MIT License** — Copyright © 2026 [Umang Sattawan (@UmangSattawan)](https://github.com/UmangSattawan).

If you use or fork YTIntel, please keep the credit:

```text
Powered by YTIntel by Umang Sattawan (@UmangSattawan) — https://github.com/UmangSattawan/ytintel
```
