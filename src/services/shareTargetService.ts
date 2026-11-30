import type { ShareTargetRepository } from "../domain/repositories/ShareTargetRepository";

export function createShareTargetService(repository: ShareTargetRepository) {
  return {
    load: () => repository.load(),
    clear: () => repository.clear(),
  };
}

export type ShareTargetService = ReturnType<typeof createShareTargetService>;
