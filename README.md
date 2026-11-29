<div align="center">

# YTIntel — Key-Free YouTube Channel & Video Intelligence Dossier

**An editorial, single-page YouTube & YouTube Music intelligence engine powered by key-free InnerTube (`youtubei.js`) — zero API keys required. Analyze creator upload schedules (IST & Local), consecutive upload gap timelines, video durations, tags, captions, comments, playlists, and trending charts.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Express](https://img.shields.io/badge/Express-Node.js-141413?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![Zero API Key](https://img.shields.io/badge/YouTube_InnerTube-Zero_API_Key-D92D20?style=flat-square&logo=youtube&logoColor=white)](https://github.com/LuanRT/YouTube.js)
[![Author](https://img.shields.io/badge/Created_by-@UmangSattawan-141413?style=flat-square&logo=github)](https://github.com/UmangSattawan)

</div>

---

## ✨ Key Features

- **100% Key-Free InnerTube Engine (`youtubei.js`)**: Runs directly on the same key-free InnerTube protocol used by YouTube and YouTube Music — **no `YOUTUBE_API_KEY`, no Google Cloud quota limits, and zero risk of key leakage or abuse when open-sourced**.
- **Single-Page Editorial Dossier Layout**: Clean Telegraph-style linear report with zero multi-tab clutter, pairing **Fraunces** (editorial serif), **Plus Jakarta Sans** (UI body), and **IBM Plex Mono** (tabular metrics).
- **Automatic Channel & Video Resolution**: Paste any `@handle`, `youtube.com/channel/UC...`, custom `/c/` URL, legacy `/user/` link, or video link (`watch?v=`, `youtu.be/`, `shorts/`).
- **Upload Schedule in Indian Standard Time (IST) & Local Time**:
  - Enriches uploads with exact ISO publish timestamps to compute average and peak publishing hours in **IST (`UTC+5:30`)** and the viewer's local timezone.
  - Breaks down uploads across Morning, Afternoon, Evening, and Night slots plus weekday frequency.
- **Consecutive Upload Gap & Inactivity Graph**:
  - Plots the exact number of days elapsed between every consecutive upload (`+2 days`, `+3 days`, or extended hiatus breaks).
  - Highlights average gap, median cadence, longest pause, and days since the latest release.
- **Video Length & Format Breakdown**:
  - Computes average duration, total hours analyzed, shortest/longest uploads, and format mix (`Shorts ≤60s`, `Standard`, `Long-form >20m`).
- **Dual-Layer Persistent Caching & Anti-Spam Rate Limiting**:
  - **Browser Cache (`localStorage` + Memory)** and **Server LRU Cache (`30m` dynamic / `24h` static)** ensure repeated links load in **0ms** without firing duplicate upstream requests.
  - Upstream rate limiting (`8 req / 15s` per IP) and in-flight request deduplication apply **only** to uncached fresh lookups.
- **Native-App Viewport Lock**: Zero page bounce (`100dvh`, `overscroll-behavior: none`), full Light & Dark editorial themes, and zero automatic network calls on initial page load.

---

## 🔌 Implemented Key-Free InnerTube Modules (14 Endpoints)

| # | Resource Module | Server Proxy Route | Cache TTL | Purpose |
| :- | :--- | :--- | :--- | :--- |
| **01** | `Videos & Trending` | `GET /api/yt/videos` | `30 min` | Video metadata, tags, durations, views & YouTube Music trending chart |
| **02** | `Channels` | `GET /api/yt/channels` | `30 min` | Channel profile, subscriber/video stats, banner, keywords & About metadata |
| **03** | `Channel Shelves` | `GET /api/yt/channel-sections` | `30 min` | Channel homepage shelves and featured playlist/channel sections |
| **04** | `Playlists` | `GET /api/yt/playlists` | `30 min` | Public playlists created by a channel |
| **05** | `Playlist Items` | `GET /api/yt/playlist-items` | `30 min` | Videos inside any channel uploads feed or public playlist |
| **06** | `Comment Threads` | `GET /api/yt/comment-threads` | `30 min` | Top-level public comment threads for a video or channel |
| **07** | `Comment Replies` | `GET /api/yt/comments` | `30 min` | Nested replies for a specific parent comment thread |
| **08** | `Global Search` | `GET /api/yt/search` | `30 min` | Key-free search across videos, channels, and playlists |
| **09** | `Channel Activities` | `GET /api/yt/activities` | `30 min` | Recent public uploads and channel activity feed |
| **10** | `Featured Channels` | `GET /api/yt/subscriptions` | `30 min` | Publicly featured / linked channels declared on the creator's homepage |
| **11** | `Captions & Subtitles` | `GET /api/yt/captions` | `30 min` | Available subtitle and caption tracks (`ASR` auto-generated vs. manual) |
| **12** | `Video Categories` | `GET /api/yt/video-categories` | `24 hrs` | Official YouTube video categories taxonomy |
| **13** | `Supported Languages` | `GET /api/yt/i18n-languages` | `24 hrs` | Supported YouTube UI and metadata languages |
| **14** | `Supported Regions` | `GET /api/yt/i18n-regions` | `24 hrs` | Supported YouTube country and region codes worldwide |

In addition, the backend exposes:
- `POST /api/channel/extract` — Resolves any channel handle/URL and computes full upload schedule, gap timeline, and duration analytics.
- `POST /api/channel/more-videos` — Paginates the next batch of uploads via InnerTube continuation and recalculates live schedule/gap metrics.
- `POST /api/extract` — Extracts a complete single-video intelligence dossier (or auto-routes channel links).
- `GET /api/yt/endpoints` — Returns the live manifest of all 14 endpoints and current server cache statistics.
- `GET /api/github/profile` — Cached proxy for the creator's public GitHub profile (`@UmangSattawan`).

---

## 🗂️ Clean Project Structure

```text
.
├── index.html                           # Editorial typography (Fraunces, Plus Jakarta Sans, IBM Plex Mono)
├── server.ts                            # Express API server, key-free InnerTube client, LRU cache & rate limiter
├── package.json                         # Scripts and dependencies (youtubei.js, express, react)
├── tsconfig.json                        # TypeScript configuration
├── vite.config.ts                       # Vite bundler configuration
└── src/
    ├── main.tsx                         # React DOM root
    ├── App.tsx                          # Main shell, theme controller, cache-first routing & footer
    ├── index.css                        # Tailwind v4 setup, light/dark tokens & native 100dvh viewport freeze
    ├── types.ts                         # TypeScript interfaces for channels, videos & YouTube resources
    ├── utils.ts                         # Number and metric formatters
    ├── utils/
    │   └── clientCache.ts               # Persistent browser cache (memory + localStorage with 30m TTL)
    └── components/
        ├── Header.tsx                   # 3-zone sticky top navigation bar + Light/Dark toggle
        ├── UrlInputBar.tsx              # Channel/Video command input with paste & quick examples
        ├── ChannelAnalyticsView.tsx     # Single-page Channel Dossier (Overview, Schedule, Gaps, Ledger, Extended)
        ├── ChannelScheduleWidget.tsx    # IST & Local timezone upload hour & weekday analyzer
        ├── ChannelGapGraph.tsx          # Interactive SVG consecutive upload gap & hiatus graph
        ├── VideoTelegraphReport.tsx     # Single-page Video Dossier (Player, Metrics, Tags, Captions, Comments)
        ├── YouTubeApiExplorer.tsx       # Live YouTube Search & 14-Endpoint Interactive Directory
        ├── GithubCreatorCard.tsx        # Auto-synced GitHub profile card for @UmangSattawan
        ├── SkeletonLoader.tsx           # Editorial loading skeleton
        └── Toast.tsx                    # Non-intrusive toast notifications
```

---

## 🚀 Quick Start (Local Development — Zero API Keys)

### 1. Clone the repository

```bash
git clone https://github.com/UmangSattawan/ytintel-dossier.git
cd ytintel-dossier
```

### 2. Install dependencies

```bash
npm install
```

### 3. Start the development server directly (no API key setup needed!)

```bash
npm run dev
```

Open **`http://localhost:3000`** in your browser.

### 4. Production build

```bash
npm run build
npm start
```

---

## 🔒 Security & Reliability Design

- **Zero API Keys or Credentials**: Completely key-free architecture — no YouTube or Gemini API keys are stored, bundled, or exposed anywhere in the repository.
- **Strict Parameter Validation**: All `/api/yt/*` routes validate video IDs, channel IDs, playlist IDs, ISO region codes, and pagination bounds before running upstream InnerTube queries.
- **Safe Plain-Text Rendering**: All YouTube comments and descriptions are rendered as plain text without raw HTML injection.

---

## 👨‍💻 Author

Built and maintained by **Umang Sattawan**
- GitHub: [@UmangSattawan](https://github.com/UmangSattawan)

---

## 📄 License

Released under the [MIT License](./LICENSE).
