import { useEffect, useState } from "react";
import { gql, type TypedDocumentNode } from "@apollo/client";
import { useMutation, useQuery } from "@apollo/client/react";
import { variantName, type StockLine } from "../../../shared/stock";
import styles from "./StockChoices.module.css";

const CHOICES: TypedDocumentNode<{ myStockExceptions: StockLine[] }, { orderId: string }> = gql`
  query MyStockChoices($orderId: ID!) {
    myStockExceptions(orderId: $orderId) {
      orderId lineId title quantity size color reported requestedProductId requestedTitle
      alternatives { productId title size color }
    }
  }
`;
type Request = { orderId: string; lineId: string; productId: string };
const REQUEST: TypedDocumentNode<{ requestAlternative: boolean }, Request> = gql`
  mutation ChooseAlternative($orderId: ID!, $lineId: ID!, $productId: ID!) {
    requestAlternative(orderId: $orderId, lineId: $lineId, productId: $productId)
  }
`;

export default function StockChoices({ orderId, arabic }: { orderId: string; arabic: boolean }) {
  const t = (ar: string, en: string) => arabic ? ar : en;
  const { data, error, loading, refetch } = useQuery(CHOICES, {
    variables: { orderId }, fetchPolicy: "no-cache", notifyOnNetworkStatusChange: false,
    pollInterval: 120_000,
    skipPollAttempt: () => typeof document === "undefined" || document.hidden,
  });
  useEffect(() => {
    const resume = () => {
      if (document.visibilityState === "visible") void refetch().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [refetch]);
  const [send, { loading: saving }] = useMutation(REQUEST);
  const [failed, setFailed] = useState(false);
  async function choose(lineId: string, productId: string) {
    setFailed(false);
    try {
      await send({ variables: { orderId, lineId, productId } });
    } catch {
      setFailed(true);
    }
    await refetch().catch(() => undefined);
  }

  if (error) return <div role="alert">
    <p>{t("تعذّر التحقق من توفر القطع.", "Could not check item availability.")}</p>
    <button className="hs-button hs-button-outline" type="button" disabled={loading}
      onClick={() => void refetch().catch(() => undefined)}>{t("إعادة المحاولة", "Try again")}</button>
  </div>;
  const lines = data?.myStockExceptions ?? [];
  if (!lines.length && !failed) return null;
  return <section className={styles.choices} aria-busy={loading || saving} dir={arabic ? "rtl" : "ltr"}>
    {failed && <p role="alert">{t("لم يُسجّل اختيارك. راجع حالة الطلب والخيارات المتاحة.", "Choice not saved. Review the current order and available options.")}</p>}
    {!!lines.length && <>
      <h2>{t("تعذّر تجهيز بعض القطع", "Some items are unavailable")}</h2>
      <p>{t("الشحن متوقف مؤقتًا. يمكنك طلب بديل لمراجعته مع المتجر. لن يتغير الطلب أو المبلغ دون موافقتك.",
        "Shipping is on hold. Request an alternative for review. Your order and payment will stay unchanged until you agree.")}</p>
    </>}
    {lines.map(line => <article key={line.lineId}>
      <h3>{variantName(line)} × {line.quantity}</h3>
      {line.requestedTitle && <p role="status">{t("اختيارك قيد المراجعة", "Your choice is under review")} · {line.requestedTitle}</p>}
      {!line.alternatives.length && <p>{t("لا يوجد بديل مناسب حاليًا.", "No compatible options are available right now.")}</p>}
      {line.alternatives.map(option => <div key={option.productId}>
        <bdi>{variantName(option)}</bdi>
        <button type="button" disabled={saving || loading || option.productId === line.requestedProductId}
          onClick={() => void choose(line.lineId, option.productId)}>
          {option.productId === line.requestedProductId
            ? t("تم الطلب", "Requested") : t("طلب هذا البديل", "Request this option")}
        </button>
      </div>)}
    </article>)}
  </section>;
}
