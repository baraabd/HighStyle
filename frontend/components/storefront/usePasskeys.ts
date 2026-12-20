import { useEffect, useState } from "react";
import { useExperience } from "./Experience";

type Action = "status" | "settings" | "login" | "authenticate" | "enroll" | "register" | "remove";

async function post<Result>(action: Action, body: unknown = {}, signal?: AbortSignal): Promise<Result> {
  const result = await fetch("/api/passkeys/" + action, {
    method: "POST", credentials: "same-origin", cache: "no-store", signal,
    headers: { "Content-Type": "application/json", "X-HighStyle-Client": "storefront" },
    body: JSON.stringify(body),
  });
  if (!result.ok) throw new Error("Passkey request could not be completed");
  return result.json();
}

export function usePasskeys() {
  const { enabled, track } = useExperience();
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!enabled || !window.isSecureContext || !navigator.credentials ||
        typeof PublicKeyCredential === "undefined" ||
        typeof PublicKeyCredential.parseCreationOptionsFromJSON !== "function" ||
        typeof PublicKeyCredential.parseRequestOptionsFromJSON !== "function" ||
        typeof PublicKeyCredential.prototype.toJSON !== "function") return;
    const controller = new AbortController();
    post<{ available: boolean }>("status", {}, controller.signal).then(status => {
      if (!controller.signal.aborted) setAvailable(status.available === true);
    }).catch(() => { /* Preserve password sign-in on older or unavailable servers. */ });
    return () => controller.abort();
  }, [enabled]);
  return { available: enabled && available, track };
}

function serialize(credential: Credential | null) {
  if (!(credential instanceof PublicKeyCredential)) throw new Error("No public-key credential");
  return credential.toJSON();
}

export async function signInWithPasskey() {
  const options = await post<PublicKeyCredentialRequestOptionsJSON>("login");
  const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options);
  const credential = await navigator.credentials.get({ publicKey });
  const result = await post<{ signedIn: boolean }>("authenticate", serialize(credential));
  if (result.signedIn !== true) throw new Error("Passkey sign-in failed");
}

export async function getEnrollment(signal: AbortSignal) {
  return (await post<{ enrolled: boolean }>("settings", {}, signal)).enrolled;
}

export async function changeEnrollment(enrolled: boolean, password: string) {
  if (enrolled) return post<{ enrolled: boolean }>("remove", { password });
  const options = await post<PublicKeyCredentialCreationOptionsJSON>("enroll", { password });
  const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(options);
  const credential = await navigator.credentials.create({ publicKey });
  return post<{ enrolled: boolean }>("register", serialize(credential));
}
