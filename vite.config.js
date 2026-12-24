import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function sanitizeVersion(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^0-9A-Za-z._+-]/g, '')
    .slice(0, 40);
  return cleaned || '1.0.0';
}

function resolveAppVersion() {
  // 1. Explicit override via VITE_APP_VERSION
  const explicit = (process.env.VITE_APP_VERSION || '').trim();
  if (explicit) return sanitizeVersion(explicit);

  let pkgVersion = '1.0.0';
  try {
    const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
    if (typeof pkg?.version === 'string' && pkg.version.trim()) {
      pkgVersion = pkg.version.trim();
    }
  } catch {
    // keep default fallback version
  }

  // 2. Git commit SHA (Vercel Git integration or local git without shell spawning)
  let sha = (process.env.VERCEL_GIT_COMMIT_SHA || '').trim().slice(0, 7);
  if (!sha) {
    try {
      sha = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .toString()
        .trim()
        .slice(0, 7);
    } catch {
      sha = '';
    }
  }
  if (sha) {
    return sanitizeVersion(`${pkgVersion}+${sha}`);
  }

  // 3. Non-Git Vercel file-upload deployment tag (never "+dev" in production)
  if (process.env.VERCEL === '1') {
    const utcDate = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const rawDpl = (process.env.VERCEL_DEPLOYMENT_ID || '').replace(/^dpl_/i, '').slice(0, 7).toLowerCase();
    const envPrefix = process.env.VERCEL_ENV === 'preview' ? 'preview-' : '';
    const suffix = rawDpl ? `${envPrefix}${utcDate}-${rawDpl}` : `${envPrefix}${utcDate}`;
    return sanitizeVersion(`${pkgVersion}+${suffix}`);
  }

  // 4. Local non-Git development fallback
  return sanitizeVersion(`${pkgVersion}+dev`);
}

const appVersion = resolveAppVersion();

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-supabase': ['@supabase/supabase-js'],
        },
      },
    },
  },
});
