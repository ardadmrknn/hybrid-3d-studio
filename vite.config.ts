import { defineConfig } from 'vite';

function resolveBase(): string {
  const repoSlug = process.env.GITHUB_REPOSITORY;
  if (!repoSlug) return './';
  const repoName = repoSlug.split('/')[1];
  if (!repoName || repoName.endsWith('.github.io')) return '/';
  return `/${repoName}/`;
}

export default defineConfig({
  base: resolveBase(),
  build: {
    outDir: 'dist',
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three')) return 'three';
        },
      },
    },
  },
});
