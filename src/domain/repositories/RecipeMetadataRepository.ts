import type { RecipeMetadata } from "../models/RecipeMetaData";

export interface RecipeMetadataRepository {
  getMetadata(url: string): Promise<RecipeMetadata>;
}

export interface ThumbnailPreviewCache {
  get(key: string): string | undefined;
  discard(key: string, failedUrl: string): void;
  getOrLoad(
    key: string,
    load: () => Promise<string | undefined>,
  ): Promise<string | undefined>;
}
