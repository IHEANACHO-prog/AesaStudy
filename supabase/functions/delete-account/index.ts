import { createClients, errorMessage, handleOptions, jsonResponse, requireUser } from '../_shared/client.ts';
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req); const user = await requireUser(userClient);
    const { error } = await admin.auth.admin.deleteUser(user.id); if (error) throw error;
    return jsonResponse({ success: true });
  } catch (error) { return jsonResponse({ error: errorMessage(error) }, 400); }
});
