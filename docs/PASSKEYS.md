# Customer passkeys in the local storefront

This opt-in experiment adds one discoverable passkey to an existing customer account. Password login stays available. A current password is needed to enroll or revoke a credential. The browser asks for device verification on enrollment and sign-in. Revocation invalidates older sessions, and password recovery clears the credential.

## Local setup

After installing the locked applications, run this from the checkout root in PowerShell.

```powershell
npm.cmd run setup:passkeys --prefix API
```

This optional install adds @simplewebauthn/server 14.2.1 to the local API node_modules with lifecycle scripts disabled. The main manifest dependencies and lockfile stay unchanged. Repeat it after npm ci. Transitive dependencies for this optional installation are not locked. Review and lock the complete provider dependency graph before any hosted rollout.

Set these values in API/.env. Preserve the existing locally generated JWT_SECRET and keep the storefront in CORS_ALLOWED_ORIGINS.

```dotenv
FRONTEND_URL=http://localhost:3000
HIGHSTYLE_MAISON_ENABLED=true
HIGHSTYLE_PASSKEYS_ENABLED=true
```

Set NEXT_PUBLIC_MAISON_ROLLOUT=100 in frontend/.env.local for the local test and restart the applications. Use the same hostname as FRONTEND_URL throughout. Remote origins require HTTPS. The server needs MongoDB permissions for an expiry index on passkey_challenges and a unique sparse index on customers.passkey.id.

## Verification

1. Use a secure browser context with WebAuthn JSON methods and a device lock. Sign in by password and open the profile in Arabic or English.
2. Enter an incorrect current password. Confirm enrollment fails. Retry with the correct password and complete device verification.
3. Sign out, choose the passkey button, cancel the device prompt and verify password sign-in is still usable.
4. Sign in with the passkey, confirm the expected account, then revoke the passkey. Verify an older session no longer works and that a subsequent login needs the password.
5. Turn off HIGHSTYLE_PASSKEYS_ENABLED and restart the API. Passkey controls should disappear on reload.

The API tests cover configuration, concurrent challenge consumption, expiry, user verification, handle association, replay prevention and revocation. Route tests use a test verifier in an isolated database. They do not certify a browser, a hardware authenticator or the optional provider. The attempt limiter is process-local. Configure shared ingress rate limits and trusted proxy hops before scaling beyond one instance.
