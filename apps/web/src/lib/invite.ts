// Invitation links (#invite=<code>) are read by the login page. Opened while someone is already
// signed in, the web client asks before signing out (D-152).

/** The invitation code in a location hash such as "#invite=inv_…", or null. */
export function inviteCode(hash: string): string | null {
  if (!hash.startsWith('#invite=')) return null;
  let code: string;
  try {
    code = decodeURIComponent(hash.slice(8)).trim();
  } catch {
    return null;
  }
  return code || null;
}
