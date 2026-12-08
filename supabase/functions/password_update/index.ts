import {
  createUserEndpoint,
  environmentConfig,
} from "../_shared/endpoint.ts";
import { SupabaseAuthGateway } from "../_shared/data/SupabaseAuthGateway.ts";
import { handlePasswordUpdate } from "../_shared/ui/passwordUpdateHandler.ts";

if (typeof Deno !== "undefined")
  Deno.serve(
    createUserEndpoint(
      "password_update",
      environmentConfig(),
      (request, context, headers) =>
        handlePasswordUpdate(
          request,
          context.userId,
          new SupabaseAuthGateway(context.resource),
          headers,
        ),
    ),
  );
