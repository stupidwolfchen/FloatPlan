import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const host = process.env.TAURI_DEV_HOST;

function resolveAppVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync('./package.json', 'utf-8')) as { version?: string };
    return pkg.version || '0.1.7';
  } catch {
    return '0.1.7';
  }
}

function resolveGitCommit(): string {
  const envSha = process.env.GITHUB_SHA || process.env.FP_GIT_COMMIT;
  if (envSha && envSha.trim()) return envSha.trim().slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

export default defineConfig(async () => ({
  plugins: [react()],
  define: {
    __FP_APP_VERSION__: JSON.stringify(resolveAppVersion()),
    __FP_GIT_COMMIT__: JSON.stringify(resolveGitCommit()),
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ['**/src-tauri/**', '**/video/**', '**/docs/**', '**/dist/**', '**/.cargo/**', '**/skills/**'],
    },
  },
  preview: {
    port: 1420,
    strictPort: true,
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'lucide-react'],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
}));
