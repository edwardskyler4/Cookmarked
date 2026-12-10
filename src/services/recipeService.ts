import type { RecipeApiRepository } from "../domain/repositories/RecipeApiRepository";

// Browser orchestration only; the Edge Function owns validation and ownership.
export function createRecipeService(
  repository: RecipeApiRepository,
): RecipeApiRepository {
  return {
    create: (recipe) => repository.create(recipe),
    convert: (tempRecipeId, recipe) => repository.convert(tempRecipeId, recipe),
    ...(repository.update && { update: repository.update.bind(repository) }),
    ...(repository.saveDraft && {
      saveDraft: repository.saveDraft.bind(repository),
    }),
  };
}
export type RecipeService = ReturnType<typeof createRecipeService>;
