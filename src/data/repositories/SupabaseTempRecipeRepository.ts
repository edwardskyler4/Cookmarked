import type { SupabaseClient } from "@supabase/supabase-js";
import type { TempRecipe } from "../../domain/models/TempRecipe";
import type { TempRecipeRepository } from "../../domain/repositories/TempRecipeRepository";
import { functionFailure } from "../functionFailure";

export class SupabaseTempRecipeRepository implements TempRecipeRepository {
  constructor(private readonly client: SupabaseClient) {}

  async list(): Promise<TempRecipe[]> {
    const { data, error } = await this.client.functions.invoke("temp_recipes", {
      method: "GET",
    });
    if (error || !Array.isArray(data))
      throw new Error(
        `Unable to load temporary recipes: ${error?.message ?? "unknown error"}`,
      );
    return data as TempRecipe[];
  }

  async remove(recipeId: number): Promise<void> {
    const { error } = await this.client.functions.invoke("temp_recipes", {
      method: "DELETE",
      body: { recipeId },
    });
    if (error)
      throw new Error(`Unable to remove temporary recipe: ${error.message}`);
  }

  async capture(
    url: string,
    sharedText = "",
  ): Promise<TempRecipe & { duplicate?: boolean }> {
    const { data, error } = await this.client.functions.invoke("capture", {
      body: { url, ...(sharedText ? { sharedText } : {}) },
    });
    if (error) {
      const { code } = await functionFailure(error);
      throw new Error(`Unable to capture recipe: ${code}`);
    }
    if (!data?.capture || typeof data.duplicate !== "boolean")
      throw new Error("Unable to capture recipe: unavailable");
    const capture = data.capture;
    return {
      recipeId: capture.captureId,
      title: capture.title,
      text: capture.description,
      sharedText: capture.sharedText,
      authorName: capture.authorName,
      externalPostId: capture.externalPostId,
      sharedFromPlatform: capture.platform,
      url: capture.canonicalUrl,
      mediaType: capture.mediaType,
      thumbnailUrl: capture.thumbnailUrl,
      ...(capture.embed ? { embed: capture.embed } : {}),
      ...(capture.postTextSource
        ? { postTextSource: capture.postTextSource }
        : {}),
      ...(capture.postTextCompleteness
        ? { postTextCompleteness: capture.postTextCompleteness }
        : {}),
      ...(capture.platformApiStatus
        ? { platformApiStatus: capture.platformApiStatus }
        : {}),
      ...(data.duplicate ? { duplicate: true } : {}),
    };
  }
}
