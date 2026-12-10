import { throwRecipeStorageError } from "./recipeStorageError.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  RecipeError,
  type RecipeInput,
  type RecipeRepository,
  type RecipeConversionRepository,
  type RecipeDraftInput,
  type RecipeEditRepository,
  type RecipeSource,
} from "../domain/RecipeRepository.ts";
import {
  matchingSocialEmbed,
  type SocialEmbed,
} from "../domain/SocialEmbed.ts";

export class SupabaseRecipeRepository
  implements RecipeRepository, RecipeConversionRepository, RecipeEditRepository
{
  constructor(private readonly client: SupabaseClient) {}

  async findProfileId(authUserId: string): Promise<number | null> {
    const { data, error } = await this.client
      .from("profile")
      .select("user_id")
      .eq("auth_user_id", authUserId)
      .maybeSingle();
    if (error) throw error;
    return data?.user_id ?? null;
  }

  async convert(
    tempRecipeId: number,
    recipe: RecipeInput & { userId: number; embed?: SocialEmbed },
  ): Promise<{ recipeId: number }> {
    const { data, error } = await this.client.rpc("convert_temp_recipe", {
      p_temp_recipe_id: tempRecipeId,
      p_recipe: {
        user_id: recipe.userId,
        ...toRow(recipe),
        ...(recipe.embed ? { embed: recipe.embed } : {}),
      },
    });
    if (error?.code === "P0002") throw new RecipeError("temp_recipe_not_found");
    if (error) throwRecipeStorageError(error);
    if (!Number.isInteger(data?.recipeId) || data.recipeId < 1)
      throw new Error("Invalid conversion response");
    return { recipeId: data.recipeId };
  }

  async findEditSource(
    userId: number,
    recipeId: number,
    temporary: boolean,
  ): Promise<RecipeSource | null> {
    type SourceRow = {
      url: string | null;
      embed: unknown;
      draft?: { url: string | null; embed: unknown } | null;
    };
    const { data, error } = await this.client
      .from(temporary ? "temp_recipe" : "recipe")
      .select(temporary ? "url,embed,draft" : "url,embed")
      .eq("user_id", userId)
      .eq("recipe_id", recipeId)
      .maybeSingle<SourceRow>();
    if (error) throwRecipeStorageError(error);
    if (!data) return null;
    // A draft can deliberately clear its URL while the original capture retains it.
    const source = data.draft ?? data;
    const url = source.url ?? "";
    const captureEmbed = data.draft
      ? matchingSocialEmbed(data.embed, data.url ?? "")
      : undefined;
    return {
      url,
      embed: matchingSocialEmbed(source.embed, url) ?? null,
      ...(captureEmbed ? { captureEmbed } : {}),
    };
  }

  async saveEdit(
    recipeId: number,
    temporary: boolean,
    recipe: RecipeDraftInput & { embed: SocialEmbed | null },
  ): Promise<{ recipeId: number }> {
    const { data, error } = await this.client.rpc("save_recipe_edit", {
      p_recipe_id: recipeId,
      p_temporary: temporary,
      p_recipe: { ...toRow(recipe), embed: recipe.embed },
    });
    if (error?.code === "P0002")
      throw new RecipeError(
        temporary ? "temp_recipe_not_found" : "recipe_not_found",
      );
    if (error) throwRecipeStorageError(error);
    if (data?.recipeId !== recipeId) throw new Error("Invalid edit response");
    return { recipeId };
  }

  async insert(
    recipe: RecipeInput & { userId: number },
  ): Promise<{ recipeId: number }> {
    const { data, error } = await this.client
      .from("recipe")
      .insert({ user_id: recipe.userId, ...toRow(recipe) })
      .select("recipe_id")
      .single();
    if (error) throwRecipeStorageError(error);
    return { recipeId: data.recipe_id };
  }
}

function toRow(recipe: RecipeDraftInput) {
  return {
    title: recipe.title,
    prep_time: recipe.prepTime,
    servings: recipe.servings,
    ingredients: recipe.ingredients,
    instructions: recipe.instructions,
    meal_type: recipe.mealType,
    course: recipe.course,
    url: recipe.url || null,
    note: recipe.note || null,
    nutrition_info: recipe.nutritionInfo || null,
    description: recipe.description || null,
    shared_from_platform: recipe.sharedFromPlatform || null,
    thumbnail_url: recipe.thumbnailUrl || null,
    ...(recipe.authorName ? { author_name: recipe.authorName } : {}),
  };
}
