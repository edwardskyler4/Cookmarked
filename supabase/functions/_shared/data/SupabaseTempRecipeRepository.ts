import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  TempRecipe,
  TempRecipeRepository,
} from "../domain/TempRecipeRepository.ts";
import type {
  Capture,
  CaptureRepository,
  NewCapture,
} from "../domain/Capture.ts";
import { matchingSocialEmbed } from "../domain/SocialEmbed.ts";

type DraftRow = {
  title: string | null;
  prep_time: string | null;
  ingredients: string | null;
  instructions: string | null;
  servings: number | null;
  meal_type: string | null;
  course: string | null;
  url: string | null;
  description: string | null;
  note: string | null;
  nutrition_info: string | null;
  shared_from_platform: string | null;
  thumbnail_url: string | null;
  embed: unknown;
};

type TempRecipeRow = {
  recipe_id: number;
  title: string;
  text: string | null;
  shared_from_platform: string | null;
  url: string | null;
  media_type: string | null;
  thumbnail_url: string | null;
  shared_text: string | null;
  author_name: string | null;
  external_post_id: string | null;
  post_text_source: Capture["postTextSource"] | null;
  post_text_completeness: Capture["postTextCompleteness"] | null;
  platform_api_status: Capture["platformApiStatus"] | null;
  embed: unknown;
  draft?: DraftRow | null;
};

export class SupabaseTempRecipeRepository
  implements TempRecipeRepository, CaptureRepository
{
  constructor(private readonly client: SupabaseClient) {}

  private async profileId(authUserId: string): Promise<number> {
    const { data, error } = await this.client
      .from("profile")
      .select("user_id")
      .eq("auth_user_id", authUserId)
      .single();
    if (error || !data) throw error ?? new Error("Profile not found");
    return data.user_id;
  }

  async list(authUserId: string): Promise<TempRecipe[]> {
    const userId = await this.profileId(authUserId);
    const { data, error } = await this.client
      .from("temp_recipe")
      .select(
        "recipe_id,title,text,shared_text,author_name,external_post_id,shared_from_platform,url,media_type,thumbnail_url,post_text_source,post_text_completeness,platform_api_status,embed,draft",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data as TempRecipeRow[]).map((row) => ({
      recipeId: row.recipe_id,
      title: row.title,
      text: row.text,
      sharedText: row.shared_text,
      authorName: row.author_name,
      externalPostId: row.external_post_id,
      sharedFromPlatform: row.shared_from_platform,
      url: row.url,
      mediaType: row.media_type,
      thumbnailUrl: row.thumbnail_url,
      postTextSource: row.post_text_source,
      postTextCompleteness: row.post_text_completeness,
      platformApiStatus: row.platform_api_status,
      embed: matchingSocialEmbed(row.embed, row.url ?? ""),
      ...(row.draft ? { draft: toDraft(row.draft) } : {}),
    }));
  }

  async remove(authUserId: string, recipeId: number): Promise<void> {
    const userId = await this.profileId(authUserId);
    const { error } = await this.client
      .from("temp_recipe")
      .delete()
      .eq("recipe_id", recipeId)
      .eq("user_id", userId);
    if (error) throw error;
  }

  async findByCanonicalUrl(
    authUserId: string,
    canonicalUrl: string,
  ): Promise<Capture | null> {
    const userId = await this.profileId(authUserId);
    const { data, error } = await this.client
      .from("temp_recipe")
      .select(
        "recipe_id,title,text,shared_text,author_name,external_post_id,shared_from_platform,url,media_type,thumbnail_url,post_text_source,post_text_completeness,platform_api_status,embed",
      )
      .eq("user_id", userId)
      .eq("url", canonicalUrl)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data ? toCapture(data as TempRecipeRow, authUserId) : null;
  }

  async save(
    capture: NewCapture,
  ): Promise<{ duplicate: boolean; capture: Capture }> {
    const { data, error } = await this.client.rpc("capture_temp_recipe", {
      p_capture: {
        title: capture.title,
        text: capture.description ?? null,
        shared_text: capture.sharedText ?? null,
        author_name: capture.authorName ?? null,
        external_post_id: capture.externalPostId ?? null,
        shared_from_platform: capture.platform,
        url: capture.canonicalUrl,
        media_type: capture.mediaType ?? null,
        thumbnail_url: capture.thumbnailUrl ?? null,
        post_text_source: capture.postTextSource ?? null,
        post_text_completeness: capture.postTextCompleteness ?? null,
        platform_api_status: capture.platformApiStatus ?? null,
        ...(capture.embed ? { embed: capture.embed } : {}),
      },
    });
    if (error) throw error;
    const result = data as { duplicate: boolean; capture: TempRecipeRow };
    return {
      duplicate: result.duplicate,
      capture: toCapture(result.capture, capture.authUserId),
    };
  }
}

function toCapture(row: TempRecipeRow, authUserId: string): Capture {
  const embed = matchingSocialEmbed(row.embed, row.url ?? "");
  return {
    captureId: row.recipe_id,
    authUserId,
    canonicalUrl: row.url ?? "",
    platform: row.shared_from_platform as Capture["platform"],
    title: row.title,
    ...(embed ? { embed } : {}),
    ...(row.text ? { description: row.text } : {}),
    ...(row.shared_text ? { sharedText: row.shared_text } : {}),
    ...(row.author_name ? { authorName: row.author_name } : {}),
    ...(row.external_post_id ? { externalPostId: row.external_post_id } : {}),
    ...(row.media_type ? { mediaType: row.media_type } : {}),
    ...(row.thumbnail_url ? { thumbnailUrl: row.thumbnail_url } : {}),
    ...(row.post_text_source ? { postTextSource: row.post_text_source } : {}),
    ...(row.post_text_completeness
      ? { postTextCompleteness: row.post_text_completeness }
      : {}),
    ...(row.platform_api_status
      ? { platformApiStatus: row.platform_api_status }
      : {}),
  };
}

function toDraft(draft: DraftRow): NonNullable<TempRecipe["draft"]> {
  return {
    title: draft.title ?? "",
    prepTime: draft.prep_time ?? "",
    ingredients: draft.ingredients ?? "",
    instructions: draft.instructions ?? "",
    servings: draft.servings ?? null,
    mealType: draft.meal_type ?? "",
    course: draft.course ?? "",
    url: draft.url ?? "",
    description: draft.description ?? "",
    note: draft.note ?? "",
    nutritionInfo: draft.nutrition_info ?? "",
    sharedFromPlatform: draft.shared_from_platform ?? "",
    thumbnailUrl: draft.thumbnail_url ?? "",
    embed: matchingSocialEmbed(draft.embed, draft.url ?? ""),
  };
}
