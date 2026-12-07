"use client";
import React from "react";
import { gql, useQuery } from "@apollo/client";
import { Col } from "reactstrap";
import styles from "./CheckoutFunnel.module.css";

const FUNNEL = gql`
  query CheckoutFunnelForDashboard($days: Int!) {
    checkoutFunnel(days: $days) {
      days
      note
      paidOrders
      steps { stage customers }
    }
  }
`;

const labels = {
  PRODUCT_VIEW: "Product viewed",
  CART_REVIEW: "Basket reviewed",
  ADDRESS_STARTED: "Address started",
  ADDRESS_READY: "Address completed",
  PAYMENT_REVIEW: "Payment reviewed"
};

type FunnelStep = { stage: keyof typeof labels; customers: number };

export default function CheckoutFunnel() {
  const { data, loading, error, refetch } = useQuery(FUNNEL, { variables: { days: 30 }, fetchPolicy: "cache-and-network" });
  const summary = data?.checkoutFunnel;
  const steps: FunnelStep[] = (summary?.steps as FunnelStep[] | undefined) ?? [];
  const first = Math.max(1, steps[0]?.customers || 0);
  return <Col lg="12">
    <section className={styles.panel} aria-labelledby="hs-funnel-title">
      <h2 id="hs-funnel-title">Checkout journey · last 30 days</h2>
      <p>Only customers who opted in to progress analytics are counted. No personal details are shown.</p>
      {loading && !summary ? <p role="status">Loading checkout metrics…</p> : error ? <p role="status">Journey metrics are available to platform administrators only.</p> : <div className={styles.rows}>
        {steps.map(step => <div key={step.stage} className={styles.row}>
          <div className={styles.labels}><span>{labels[step.stage] || step.stage}</span><span>{step.customers}</span></div>
          <div className={styles.track} role="meter" aria-label={labels[step.stage]} aria-valuemin={0} aria-valuemax={first} aria-valuenow={Math.min(first,step.customers)}>
            <div className={styles.bar} style={{ width: Math.min(100, Math.round(step.customers / first * 100)) + "%" }} />
          </div>
        </div>)}
        <div className={styles.total}><strong>Verified paid orders: {summary?.paidOrders ?? 0}</strong><p>{summary?.note}</p></div>
      </div>}
      <button type="button" className="btn btn-outline-dark mt-3" onClick={() => refetch()} disabled={loading}>Refresh metrics</button>
    </section>
  </Col>;
}
