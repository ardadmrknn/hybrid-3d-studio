import { defineConfig, type Plugin } from 'vite';
import { modelAssetPaths } from './src/shared/modelAssetPaths.ts';

function resolveBase(): string {
  const repoSlug = process.env.GITHUB_REPOSITORY;
  if (!repoSlug) return './';
  const repoName = repoSlug.split('/')[1];
  if (!repoName || repoName.endsWith('.github.io')) return '/';
  return `/${repoName}/`;
}

function preloadSelectedModel(): Plugin {
  let base: string;
  return {
    name: 'preload-selected-model',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'pre',
      handler() {
        const modelUrls = Object.fromEntries(
          Object.entries(modelAssetPaths).map(([id, path]) => [id, `${base}${path}`]),
        );
        return [{
          tag: 'script',
          injectTo: 'head-prepend',
          children: `(() => {
  const models = ${JSON.stringify(modelUrls).replaceAll('<', '\\u003c')};
  const selected = new URLSearchParams(location.search).get('char');
  if (!Object.hasOwn(models, selected)) return;
  const link = document.createElement('link');
  link.rel = 'preload';
  link.as = 'fetch';
  link.crossOrigin = 'anonymous';
  link.href = models[selected];
  document.head.append(link);
})();`,
        }];
      },
    },
  };
}

export default defineConfig({
  base: resolveBase(),
  plugins: [preloadSelectedModel()],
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
