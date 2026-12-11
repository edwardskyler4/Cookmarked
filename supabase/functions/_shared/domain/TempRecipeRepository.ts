import type {
  PlatformApiStatus,
  PostTextCompleteness,
  PostTextSource,
} from "./Capture.ts";
import type { RecipeDraftInput } from "./RecipeRepository.ts";
import type { SocialEmbed } from "./SocialEmbed.ts";

export interface TempRecipe {
  recipeId: number;
  title: string;
  text: string | null;
  sharedFromPlatform: string | null;
  url: string | null;
  mediaType: string | null;
  thumbnailUrl: string | null;
  postTextSource?: PostTextSource | null;
  postTextCompleteness?: PostTextCompleteness | null;
  platformApiStatus?: PlatformApiStatus | null;
  embed?: SocialEmbed;
  draft?: RecipeDraftInput & { embed?: SocialEmbed };
}

export interface TempRecipeRepository {
  list(authUserId: string): Promise<TempRecipe[]>;
  remove(authUserId: string, recipeId: number): Promise<void>;
}
