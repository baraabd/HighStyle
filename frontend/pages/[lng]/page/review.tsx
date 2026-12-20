import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import { toast } from "react-toastify/unstyled";
import CommonLayout from "../../../components/shop/common-layout";
import LocalLink from "../../../components/LocalLink";
import { orderDate } from "../../../components/storefront/OrderSummary";
import { validId } from "../../../components/storefront/checkoutRecovery";
import useCustomer from "../../../components/storefront/useCustomer";
import useStoreText from "../../../components/storefront/useStoreText";
import { GET_REVIEWS } from "../../../GraphQL/Queries/reviewQueries";
import { WRITE_REVIEW, UPDATE_REVIEW } from "../../../GraphQL/Mutations/reviewMutations";

export default function Reviews() {
  const { query } = useRouter();
  const { locale, text } = useStoreText();
  const { customer, ready } = useCustomer();
  const productId = validId(query.id) ? query.id : "";
  const { data, loading, error, refetch } = useQuery(GET_REVIEWS, {
    variables: { productId }, skip: !productId, fetchPolicy: "cache-and-network",
  });
  const reviews = data?.getReviews ?? [];
  const ownReview = reviews.find(review => review.userId.id === customer?.id);
  const average = reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : null;
  const [write, writing] = useMutation(WRITE_REVIEW);
  const [update, updating] = useMutation(UPDATE_REVIEW);
  const [limit, setLimit] = useState(3);
  const [busy, setBusy] = useState(false);
  const ar = locale === "ar";
  const title = ar ? "تقييمات المنتج" : "Product reviews";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customer || !productId || busy || loading || error) return;
    const values = new FormData(event.currentTarget);
    const rating = Number(values.get("rating"));
    const comment = values.get("comment");
    if (typeof comment !== "string" || !comment.trim() || comment.length > 500 ||
      !Number.isInteger(rating) || rating < 1 || rating > 5) {
      toast.error(text("required"));
      return;
    }
    const variables = { productId, userId: customer.id, rating, comment: comment.trim() };
    setBusy(true);
    try {
      if (ownReview) await update({ variables });
      else await write({ variables });
      await refetch();
      toast.success(ar ? "تم حفظ التقييم" : "Review saved");
    } catch { toast.error(ar ? "تعذر تأكيد التقييم." : "Could not confirm your review."); }
    finally { setBusy(false); }
  }

  return <CommonLayout title={title}>
    <section className="hs-container hs-page-space hs-confirmation">
      <div className="hs-page-heading"><h1>{title}</h1>
        {average !== null && <p><bdi>{average.toLocaleString(locale, { maximumFractionDigits: 1 })} / 5</bdi> ({reviews.length})</p>}
      </div>
      {!productId ? <LocalLink href="/shop" className="hs-button">{text("explore")}</LocalLink> :
        loading && !data ? <div role="status" className="hs-spinner" /> :
        error ? <button className="hs-button" onClick={() => refetch()}>{text("retry")}</button> :
        <>
          <LocalLink href={`/product-details/${productId}`} className="hs-text-button">{text("details")}</LocalLink>
          {reviews.slice(0, limit).map(review => <article key={review.id} className="hs-card">
            <h2>{review.userId.firstname} {review.userId.lastname} · <bdi>{review.rating}/5</bdi></h2>
            <small>{orderDate(review.updatedAt, locale)}</small>
            <p dir="auto" style={{ overflowWrap: "anywhere" }}>{review.comment}</p>
          </article>)}
          {limit < reviews.length && <button className="hs-button" onClick={() => setLimit(limit + 3)}>{text("next")}</button>}
          {ready && (customer ? <form className="hs-card" method="post" onSubmit={submit}
            key={ownReview?.id ?? customer.id + productId} aria-busy={busy}>
            <label className="hs-field">{ar ? "التقييم" : "Rating"}
              <select name="rating" defaultValue={ownReview?.rating ?? ""} required>
                <option value="" disabled>—</option>
                {[5, 4, 3, 2, 1].map(score => <option value={score} key={score}>{score} / 5</option>)}
              </select>
            </label>
            <label className="hs-field">{text("writeReview")}
              <textarea name="comment" rows={4} maxLength={500} required dir="auto" defaultValue={ownReview?.comment} />
            </label>
            <button type="submit" className="hs-button" disabled={busy || loading || writing.loading || updating.loading}>
              {ownReview ? (ar ? "حفظ التعديل" : "Update review") : text("writeReview")}
            </button>
          </form> : <LocalLink className="hs-button"
            href={`/page/account/login?returnTo=${encodeURIComponent(`/${locale}/page/review?id=${productId}`)}`}>{text("signIn")}</LocalLink>)}
        </>}
    </section>
  </CommonLayout>;
}
