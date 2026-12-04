import {
  RecipeError,
  type RecipeEditRepository,
} from "../domain/RecipeRepository.ts";
import {
  type EmbedProvider,
  matchingSocialEmbed,
  socialPostTarget,
} from "../domain/SocialEmbed.ts";
import {
  recipeId,
  validateCompletedRecipe,
  validateRecipeDraft,
} from "./createRecipe.ts";
import { discoverSocialEmbed } from "./discoverSocialEmbed.ts";

export async function editRecipe(
  repository: RecipeEditRepository,
  authUserId: string,
  inputId: unknown,
  temporary: boolean,
  input: unknown,
  provider?: EmbedProvider,
): Promise<{ recipeId: number }> {
  const id = recipeId(inputId, temporary ? "draftId" : "recipeId");
  const { authorName: _authorName, ...recipe } = temporary
    ? validateRecipeDraft(input)
    : validateCompletedRecipe(input);
  const userId = await repository.findProfileId(authUserId);
  if (userId === null) throw new RecipeError("profile_not_found");
  const current = await repository.findEditSource(userId, id, temporary);
  if (!current)
    throw new RecipeError(
      temporary ? "temp_recipe_not_found" : "recipe_not_found",
    );
  const embed =
    matchingSocialEmbed(current.embed, recipe.url) ??
    matchingSocialEmbed(current.captureEmbed, recipe.url) ??
    (await discoverSocialEmbed(provider, recipe.url));

  return repository.saveEdit(id, temporary, {
    ...recipe,
    sharedFromPlatform:
      socialPostTarget(recipe.url)?.reference.platform ??
      recipe.sharedFromPlatform,
    embed: embed ?? null,
  });
}
