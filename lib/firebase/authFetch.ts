import { auth } from "./config";

/** Bearer header carrying the signed-in user's Firebase ID token ({} if signed out). */
export async function getAuthHeaders(): Promise<Record<string, string>> {
  try {
    await auth.authStateReady?.();
    const user = auth.currentUser;
    if (!user) return {};
    const token = await user.getIdToken();
    return { Authorization: `Bearer ${token}` };
  } catch {
    return {};
  }
}

/** fetch() that attaches the Firebase ID token to same-origin API calls. */
export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  const auth = await getAuthHeaders();
  for (const [k, v] of Object.entries(auth)) headers.set(k, v);
  return fetch(input, { ...init, headers });
}
