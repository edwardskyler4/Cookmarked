import { createUserEndpoint, environmentConfig } from "../_shared/endpoint.ts";
import { SupabaseTempRecipeRepository } from "../_shared/data/SupabaseTempRecipeRepository.ts";
import { createHttpMetadataProvider } from "../_shared/services/metadataProvider.ts";
import { handleCapture } from "../_shared/ui/captureHandler.ts";
import { createMetaEmbedProvider } from "../_shared/data/metaEmbedProvider.ts";

export const createCaptureEndpoint = (
  config: Parameters<typeof createUserEndpoint>[1],
) =>
  createUserEndpoint("capture", config, (request, context, headers) =>
    handleCapture(
      request,
      context.userId,
      new SupabaseTempRecipeRepository(context.resource),
      createHttpMetadataProvider(),
      headers,
      createMetaEmbedProvider(),
    ),
  );

if (typeof Deno !== "undefined")
  Deno.serve(createCaptureEndpoint(environmentConfig()));
