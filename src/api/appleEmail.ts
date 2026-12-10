// appleEmail.ts
// "Continue with Apple" on the onboarding email step. GardenWise has no
// accounts: this only asks Apple for the person's email address (real, or
// an @privaterelay.appleid.com address if they choose Hide My Email), so the
// Sunday email can start without any typing.

import * as AppleAuthentication from 'expo-apple-authentication';

export function appleSignInAvailable(): Promise<boolean> {
  return AppleAuthentication.isAvailableAsync().catch(() => false);
}

/** The email Apple shares, null if they cancel or none comes back. */
export async function emailFromApple(): Promise<string | null> {
  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
    // Apple sends the email itself only the first time someone uses Sign in
    // with Apple for an app; after that it's only inside the identity token.
    return credential.email ?? emailInToken(credential.identityToken);
  } catch {
    // ERR_REQUEST_CANCELED when they close the sheet, or anything else:
    // either way they can still type an email or tap Not now.
    return null;
  }
}

function emailInToken(token: string | null): string | null {
  if (!token) return null;
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = payload + '='.repeat((4 - (payload.length % 4)) % 4);
    const claims = JSON.parse(atob(padded)) as { email?: unknown };
    return typeof claims.email === 'string' ? claims.email : null;
  } catch {
    return null;
  }
}
