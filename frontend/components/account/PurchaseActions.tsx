import { useQuery } from "@apollo/client/react";
import { GET_MY_ORDERS } from "../../GraphQL/Queries/orderQueries";
import GuestUpgrade from "../checkout/GuestUpgrade";
import OrderChanges from "../checkout/OrderChanges";
import { postPurchaseText } from "../checkout/postPurchaseText";
import OrderSummary from "../storefront/OrderSummary";
import { Loading, Retry, useAccountText } from "./shared";

type Props = {
  customerId: string;
  orderId: string;
  guest: boolean;
  refresh: () => Promise<unknown>;
};

// The picker only needs summaries. Load the selected address on demand and
// keep guest access on the owner-scoped order API, including during refresh.
export default function PurchaseActions({ customerId, orderId, guest, refresh }: Props) {
  const { locale, text } = useAccountText();
  const copy = postPurchaseText(locale);
  const { data, error, refetch } = useQuery(GET_MY_ORDERS, {
    variables: { customerId, orderId, details: true }, fetchPolicy: "no-cache", notifyOnNetworkStatusChange: false,
  });
  const reload = () => Promise.all([refetch(), refresh()]);
  if (error) return <Retry retry={reload} />;
  if (!data) return <Loading />;
  const order = data.GetMyOrder?.find(row => row.id === orderId);
  if (!order) return <p role="status">{text("orderNotFound")}</p>;
  const paid = order.paymentStatus === "PAID";
  const canceling = paid && !!order.cancellationRequestedAt;
  return <>
    {canceling && <p className="ac-arrival" role="status"><strong>{copy.refundPending}</strong>{copy.refundNote}</p>}
    {paid && !canceling && <OrderChanges order={order} customerId={customerId} reload={reload} />}
    {guest && <OrderSummary order={order} />}
    {guest && paid && !canceling && <GuestUpgrade orderId={orderId} locale={locale} />}
  </>;
}
