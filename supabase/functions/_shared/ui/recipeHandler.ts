import type {
  RecipeRepository,
  RecipeConversionRepository,
  RecipeEditRepository,
} from "../domain/RecipeRepository.ts";
import { RecipeError } from "../domain/RecipeRepository.ts";
import { createRecipe, convertTempRecipe } from "../services/createRecipe.ts";
import { editRecipe } from "../services/editRecipe.ts";
import type { EmbedProvider } from "../domain/SocialEmbed.ts";
import { readJson } from "./apiError.ts";
import { jsonResponse } from "./http.ts";

export async function handleRecipe(
  request: Request,
  userId: string,
  repository: RecipeRepository &
    Partial<RecipeConversionRepository & RecipeEditRepository>,
  headers: Headers,
  embedProvider?: EmbedProvider,
): Promise<Response> {
  const body = await readJson(request);
  if (
    body &&
    typeof body === "object" &&
    ("draftId" in body || "recipeId" in body)
  ) {
    if ("tempRecipeId" in body || ("draftId" in body && "recipeId" in body)) {
      throw new RecipeError("invalid_input");
    }
    const { findEditSource, saveEdit } = repository;
    if (!findEditSource || !saveEdit) throw new RecipeError("unavailable");
    return jsonResponse(
      200,
      await editRecipe(
        {
          findProfileId: (id) => repository.findProfileId(id),
          findEditSource: findEditSource.bind(repository),
          saveEdit: saveEdit.bind(repository),
        },
        userId,
        "draftId" in body ? body.draftId : body.recipeId,
        "draftId" in body,
        body,
        embedProvider,
      ),
      headers,
    );
  }
  if (body && typeof body === "object" && "tempRecipeId" in body) {
    const convert = repository.convert?.bind(repository);
    if (!convert) throw new RecipeError("unavailable");
    return jsonResponse(
      201,
      await convertTempRecipe(
        {
          findProfileId: (id) => repository.findProfileId(id),
          findEditSource: repository.findEditSource?.bind(repository),
          convert,
        },
        userId,
        body.tempRecipeId,
        body,
        embedProvider,
      ),
      headers,
    );
  }
  return jsonResponse(
    201,
    await createRecipe(repository, userId, body),
    headers,
  );
}
