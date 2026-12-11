import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { supabase } from "./data/supabaseClient";
import { SupabaseAuthRepository } from "./data/repositories/SupabaseAuthRepository";
import { createAuthService } from "./services/authService";
import { SupabaseRecipeApiRepository } from "./data/repositories/SupabaseRecipeApiRepository";
import { createRecipeService } from "./services/recipeService";
import { SupabaseRecipeRepository } from "./data/repositories/SupabaseRecipeRepository";
import { SupabaseProfileRepository } from "./data/repositories/SupabaseProfileRepository";
import { createProfileService } from "./services/profileService";
import { SupabaseTempRecipeRepository } from "./data/repositories/SupabaseTempRecipeRepository";
import { SupabaseRecipeMetadataRepository } from "./data/repositories/SupabaseRecipeMetadataRepository";
import { createRecipeMetadataService } from "./services/recipeMetadataService";
import { createThumbnailPreviewCache } from "./data/thumbnailPreviewCache";
import {
  loadPendingSharedLink,
  clearPendingSharedLink,
} from "./data/browserShareTarget";
import { createShareTargetService } from "./services/shareTargetService";

const recipeService = createRecipeService(
  new SupabaseRecipeApiRepository(supabase),
);
const metadataRepository = new SupabaseRecipeMetadataRepository(supabase);
const createSessionMetadataService = () =>
  createRecipeMetadataService(
    metadataRepository,
    createThumbnailPreviewCache(),
  );
const authService = createAuthService(new SupabaseAuthRepository(supabase));
const profileService = createProfileService(
  new SupabaseProfileRepository(supabase),
);
const shareTargetService = createShareTargetService({
  load: () => loadPendingSharedLink(window.location.href),
  clear: clearPendingSharedLink,
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App
      authService={authService}
      recipeService={recipeService}
      recipeMetadataService={createSessionMetadataService}
      recipeReader={new SupabaseRecipeRepository(supabase)}
      profileService={profileService}
      tempRecipeRepository={new SupabaseTempRecipeRepository(supabase)}
      shareTargetService={shareTargetService}
    />
  </StrictMode>,
);
