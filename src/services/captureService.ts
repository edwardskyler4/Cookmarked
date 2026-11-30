import type { TempRecipeRepository } from "../domain/repositories/TempRecipeRepository";

// Capture rules and ownership are enforced by the authenticated Edge Function.
export function captureLink(
  repository: Pick<TempRecipeRepository, "capture">,
  url: string,
  sharedText: string,
) {
  if (!repository.capture) throw new Error("Capture is unavailable.");
  return repository.capture(url, sharedText);
}
