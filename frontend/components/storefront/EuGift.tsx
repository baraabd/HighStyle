import { useEffect, useState } from "react";
type Translate = (en: string, ar: string, sv: string) => string;
type Gift = { kind: "message" | "link"; value: string };
async function requestGift(input: unknown) {
  const result = await fetch("/api/eu-gift", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(5000),
  });
  if (!result.ok) throw Error("Unavailable");
  return result.json();
}
export default function EuGift({ t }: { t: Translate }) {
  const [slug, setSlug] = useState(""),
    [owner, setOwner] = useState(""),
    [kind, setKind] = useState("message"),
    [value, setValue] = useState(""),
    [lock, setLock] = useState(false);
  const [gift, setGift] = useState<Gift>(),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState("");
  useEffect(() => {
    const id = new URLSearchParams(location.hash.slice(1)).get("gift");
    if (!id || !/^[a-zA-Z0-9_-]{43}$/.test(id)) return;
    setSlug(id);
    let active = true;
    requestGift({ action: "read", publicSlug: id })
      .then((data) => {
        if (active) setGift(data);
      })
      .catch(() => {
        if (active) setStatus("unavailable");
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section>
      <h2>{t("Your NFC gift", "هدية NFC الخاصة بك", "Din NFC-gåva")}</h2>
      {gift && (
        <p dir="auto">
          {gift.kind === "link" && /^https:\/\//i.test(gift.value) ? (
            <a href={gift.value} rel="noreferrer noopener nofollow">
              {gift.value}
            </a>
          ) : (
            gift.value
          )}
        </p>
      )}
      <details open={!!slug && !gift}>
        <summary>
          {t("Activate or edit", "تفعيل أو تعديل", "Aktivera eller redigera")}
        </summary>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setStatus("");
            try {
              const next = {
                kind:
                  kind === "link" ? ("link" as const) : ("message" as const),
                value,
              };
              await requestGift({
                action: "update",
                publicSlug: slug,
                ownerKey: owner,
                gift: next,
                lock,
              });
              setOwner("");
              setGift(next);
              setStatus("saved");
              history.replaceState(null, "", "#gift=" + slug);
            } catch {
              setStatus("error");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            {t("Piece code", "رمز القطعة", "Smyckeskod")}
            <input
              required
              pattern="[a-zA-Z0-9_\-]{43}"
              dir="ltr"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
            />
          </label>
          <label>
            {t(
              "Private edit key",
              "مفتاح التعديل الخاص",
              "Privat redigeringsnyckel",
            )}
            <input
              required
              type="password"
              autoComplete="off"
              dir="ltr"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
            />
          </label>
          <label>
            {t("Gift type", "نوع الهدية", "Typ")}
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="message">
                {t("Message", "رسالة", "Meddelande")}
              </option>
              <option value="link">HTTPS</option>
            </select>
          </label>
          <label>
            {t(
              "Content visible to anyone with the code",
              "المحتوى متاح لكل من يملك رمز القطعة",
              "Innehåll synligt för alla med koden",
            )}
            <input
              required
              type={kind === "link" ? "url" : "text"}
              dir="auto"
              maxLength={500}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={lock}
              onChange={(e) => setLock(e.target.checked)}
            />
            {t(
              "Permanently prevent changes",
              "منع أي تعديل مستقبلي نهائياً",
              "Lås permanent",
            )}
          </label>
          <button disabled={busy}>
            {t("Save gift", "حفظ الهدية", "Spara gåvan")}
          </button>
        </form>
      </details>
      <p role="status">
        {status === "saved"
          ? t("Saved", "تم الحفظ", "Sparat")
          : status === "error"
            ? t(
                "Check your codes, content and lock status.",
                "تحقق من الرموز والمحتوى وحالة القفل.",
                "Kontrollera koder, innehåll och lås.",
              )
            : status === "unavailable"
              ? t(
                  "Gift not available yet",
                  "الهدية غير متاحة بعد",
                  "Gåvan är inte tillgänglig än",
                )
              : ""}
      </p>
    </section>
  );
}
