import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { allowedOrigins } from "./http";

// Keep the optional provider outside the default (offline) build. Only the
// reviewed package version installed by setup:passkeys is accepted at runtime.
const packageName = "@simplewebauthn/server";
const packageVersion = "14.2.1";
type Credential = { id: string; publicKey: Uint8Array; counter: number };
type Verification = {
  response: unknown;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRPID: string;
  requireUserVerification: true;
};

export interface PasskeyProvider {
  generateRegistrationOptions(options: {
    rpName: string; rpID: string; userName: string; timeout: number; attestationType: "none";
    authenticatorSelection: { residentKey: "required"; userVerification: "required" };
  }): Promise<{ challenge: string; user: { id: string } }>;
  generateAuthenticationOptions(options: {
    rpID: string; timeout: number; userVerification: "required";
  }): Promise<{ challenge: string }>;
  verifyRegistrationResponse(options: Verification): Promise<{
    verified: boolean; registrationInfo?: { credential: Credential; userVerified: boolean };
  }>;
  verifyAuthenticationResponse(options: Verification & { credential: Credential }): Promise<{
    verified: boolean; authenticationInfo: { newCounter: number; userVerified: boolean };
  }>;
}

export function passkeyOrigin(env: NodeJS.ProcessEnv = process.env) {
  if (env.HIGHSTYLE_MAISON_ENABLED !== "true" || env.HIGHSTYLE_PASSKEYS_ENABLED !== "true" || !env.FRONTEND_URL || !env.JWT_SECRET) return null;
  try {
    const origin = new URL(env.FRONTEND_URL);
    if (origin.origin !== env.FRONTEND_URL || !allowedOrigins(env).has(origin.origin)) return null;
    const local = env.NODE_ENV !== "production" && origin.hostname === "localhost" && origin.protocol === "http:";
    if (!local && origin.protocol !== "https:") return null;
    return { origin: origin.origin, rpID: origin.hostname };
  } catch { return null; }
}

export async function loadPasskeyProvider(): Promise<PasskeyProvider | null> {
  try {
    const manifest = resolve(__dirname, "../../node_modules", packageName, "package.json");
    const metadata: unknown = JSON.parse(await readFile(manifest, "utf8"));
    if (!metadata || typeof metadata !== "object" || !("version" in metadata) || metadata.version !== packageVersion) return null;
    const provider: PasskeyProvider = await import(packageName);
    const methods = [provider.generateAuthenticationOptions, provider.generateRegistrationOptions,
      provider.verifyAuthenticationResponse, provider.verifyRegistrationResponse];
    if (methods.every(method => typeof method === "function")) return provider;
  } catch { /* Missing optional packages must never change existing password authentication. */ }
  return null;
}
