import type { SharedLink } from "../models/SharedLink";

export interface ShareTargetRepository {
  load(): SharedLink | null;
  clear(): void;
}
