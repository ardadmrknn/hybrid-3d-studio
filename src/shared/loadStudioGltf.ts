import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

declare global {
  interface Window {
    __STUDIO_MODEL_PRELOAD__?: Map<string, Promise<ArrayBuffer>>;
  }
}

/** Consume the startup fetch once and use the standard loader for later attempts. */
export async function loadStudioGltf(loader: GLTFLoader, url: string) {
  const preloads = window.__STUDIO_MODEL_PRELOAD__;
  const pending = preloads?.get(url);
  if (!pending) return loader.loadAsync(url);
  preloads?.delete(url);

  loader.manager.itemStart(url);
  try {
    return await loader.parseAsync(await pending, loader.resourcePath || new URL('.', url).href);
  } catch (error) {
    loader.manager.itemError(url);
    throw error;
  } finally {
    loader.manager.itemEnd(url);
  }
}
