export interface TempRecipe {
  recipeId: number;
  title: string;
  text?: string;
  sharedText?: string;
  authorName?: string;
  externalPostId?: string;
  url?: string;
  sharedFromPlatform?: string;
  mediaType?: string;
  thumbnailUrl?: string;
}
