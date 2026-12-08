import type { PasswordUpdateGateway } from "../domain/PasswordUpdateGateway.ts";
import { updatePassword } from "../services/updatePassword.ts";
import { readJson } from "./apiError.ts";

export async function handlePasswordUpdate(
  request: Request,
  _userId: string,
  gateway: PasswordUpdateGateway,
  headers: Headers,
): Promise<Response> {
  await updatePassword(gateway, await readJson(request));
  return new Response(null, { status: 204, headers });
}
