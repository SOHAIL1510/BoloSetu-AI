/**
 * NEXTAUTH_SECRET signs session tokens and TTS audio URLs. There is deliberately no
 * fallback: a default value in source would let anyone forge sessions.
 */
export function getAuthSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new Error("NEXTAUTH_SECRET is not set");
  }
  return secret;
}
