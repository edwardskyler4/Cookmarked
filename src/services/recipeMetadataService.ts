import type {
  RecipeMetadataRepository,
  ThumbnailPreviewCache,
} from "../domain/repositories/RecipeMetadataRepository";

function httpUrl(value?: string | null): URL | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (
      ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      return url;
  } catch {
    return undefined;
  }
}

export function thumbnailPreview(
  repository: RecipeMetadataRepository | undefined,
  sourceUrl?: string,
  thumbnailUrl?: string,
  cache?: ThumbnailPreviewCache,
) {
  const source = httpUrl(sourceUrl)?.href;
  const saved = httpUrl(thumbnailUrl);
  const key = JSON.stringify([source, saved?.href]);
  return {
    url: cache?.get(key) ?? saved?.href,
    discard: (failedUrl: string) => cache?.discard(key, failedUrl),
    async refresh(failedUrl: string) {
      if (!source || !saved || !repository) return;
      const imported = ["cdninstagram.com", "fbcdn.net", "pinimg.com"].some(
        (domain) =>
          saved.hostname === domain || saved.hostname.endsWith(`.${domain}`),
      );
      if (!imported) return;
      const load = async () => {
        const metadata = await repository.getMetadata(source);
        const fresh = httpUrl(metadata.thumbnailUrl)?.href;
        if (metadata.sourceUrl === source && fresh !== failedUrl) return fresh;
      };
      return cache ? cache.getOrLoad(key, load) : load();
    },
  };
}

export interface RecipeMetadataService extends RecipeMetadataRepository {
  thumbnailPreview?: (
    sourceUrl?: string,
    thumbnailUrl?: string,
  ) => ReturnType<typeof thumbnailPreview>;
}

export function createRecipeMetadataService(
  repository: RecipeMetadataRepository,
  cache?: ThumbnailPreviewCache,
): RecipeMetadataService {
  return {
    getMetadata: (url) => repository.getMetadata(url),
    thumbnailPreview: (sourceUrl, thumbnailUrl) =>
      thumbnailPreview(repository, sourceUrl, thumbnailUrl, cache),
  };
}
