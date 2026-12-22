# Roam50 PWA

50-State Atlas, 63 National Parks Passport, and TPA/PIE Points Travel Optimizer.

## Local Setup (Windows)

1. Extract this zip into `C:\Users\efurq\Downloads\GemsTravel`
2. Open PowerShell or Terminal in that folder:
   ```bash
   cd C:\Users\efurq\Downloads\GemsTravel
   npm install
   npm run dev
   ```
3. Open `http://localhost:5173`.

## Deploy to GitHub & Vercel (`roam50.furqan.one`)

```bash
git init
git add .
git commit -m "Initial Roam50 PWA"
git branch -M main
git remote add origin https://github.com/<your-username>/roam50.git
git push -u origin main
```

Import the repository in Vercel, add `roam50.furqan.one` under **Settings → Domains**, and add the Vercel CNAME record in Spaceship DNS Management.
