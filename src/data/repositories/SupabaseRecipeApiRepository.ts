import { functionFailure } from "../functionFailure";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  RecipeSaveError,
  type RecipeApiRepository,
  type RecipeDraft,
  type UnfinishedRecipeDraft,
} from "../../domain/repositories/RecipeApiRepository";

export class SupabaseRecipeApiRepository implements RecipeApiRepository {
  constructor(private readonly client: SupabaseClient) {}

  create(recipe: RecipeDraft): Promise<{ recipeId: number }> {
    return this.save(recipe);
  }

  update(recipeId: number, recipe: RecipeDraft): Promise<{ recipeId: number }> {
    return this.save({ ...recipe, recipeId });
  }

  saveDraft(
    draftId: number,
    recipe: UnfinishedRecipeDraft,
  ): Promise<{ recipeId: number }> {
    return this.save({ ...recipe, draftId });
  }

  convert(
    tempRecipeId: number,
    recipe: RecipeDraft,
  ): Promise<{ recipeId: number }> {
    return this.save({ ...recipe, tempRecipeId });
  }

  private async save(
    recipe: UnfinishedRecipeDraft & {
      tempRecipeId?: number;
      draftId?: number;
      recipeId?: number;
    },
  ): Promise<{ recipeId: number }> {
    const { data, error } = await this.client.functions.invoke("recipes_save", {
      body: recipe,
    });
    if (error) {
      const { code, field } = await functionFailure(error);
      throw new RecipeSaveError(code, field);
    }
    if (!Number.isInteger(data?.recipeId))
      throw new RecipeSaveError("unavailable");
    return { recipeId: data.recipeId };
  }
}
