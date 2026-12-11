import type { ThumbnailPreviewCache } from "../domain/repositories/RecipeMetadataRepository";

export function createThumbnailPreviewCache(): ThumbnailPreviewCache {
  const images = new Map<string, string>();
  const pending = new Map<string, Promise<string | undefined>>();
  return {
    get: (key) => images.get(key),
    discard(key, failedUrl) {
      if (images.get(key) === failedUrl) images.delete(key);
    },
    getOrLoad(key, load) {
      const image = images.get(key);
      if (image) return Promise.resolve(image);
      const existing = pending.get(key);
      if (existing) return existing;
      const request = load()
        .then((url) => {
          if (url) images.set(key, url);
          return url;
        })
        .finally(() => pending.delete(key));
      pending.set(key, request);
      return request;
    },
  };
}
