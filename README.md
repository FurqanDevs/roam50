# Roam50 PWA

50-State Atlas, 63 National Parks Passport, Top 50 U.S. Metro Cities Tracker, Live Cloud Explorers Board, and Travel Optimizer.

## Local Setup

1. Copy `.env.example` to `.env.local` and set your Supabase URL and publishable key:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
2. Run locally:

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

## Cloud Sync & Magic Link Auth
- Powered by **Supabase** (Postgres + Row-Level Security + Realtime + Email Magic Link Auth).
- Profiles are **Discoverable by default** on the live Explorers board with an opt-out **Private Mode** toggle.
- Email addresses, trip notes, and saved trip briefs are stored in owner-only RLS-protected tables.
