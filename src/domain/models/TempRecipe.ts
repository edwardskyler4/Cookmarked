import type { SocialEmbed } from "../../../supabase/functions/_shared/domain/SocialEmbed";
import type { UnfinishedRecipeDraft } from "../repositories/RecipeApiRepository";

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
  embed?: SocialEmbed;
  draft?: UnfinishedRecipeDraft & { embed?: SocialEmbed };
  postTextSource?: "platform_api" | "open_graph" | null;
  postTextCompleteness?: "complete" | "partial" | "unknown" | null;
  platformApiStatus?:
    | "available"
    | "partial"
    | "unsupported_or_inaccessible"
    | "temporary_failure"
    | "not_attempted"
    | null;
}
