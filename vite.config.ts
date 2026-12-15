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
  const url = new URL(models[selected], document.baseURI).href;
  const request = fetch(url).then(response => {
    if (!response.ok) throw new Error('Model fetch failed with HTTP ' + response.status);
    return response.arrayBuffer();
  });
  window.__STUDIO_MODEL_PRELOAD__ = new Map([[url, request]]);
  // The model loader may attach its handler after the request has failed.
  void request.catch(() => {});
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
