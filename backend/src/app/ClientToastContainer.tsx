"use client";

import dynamic from "next/dynamic";

// Keep the v10 ToastContainer on the client to avoid SSR/browser mismatches.
// Notifications are UI-only and do not need server rendering; load the widget
// strictly on the client so Next 16 never sees an undefined server export.
const ToastContainer = dynamic(
  () => import("react-toastify").then(({ ToastContainer }) => ToastContainer),
  { ssr: false },
);

export default function ClientToastContainer() {
  return <ToastContainer />;
}
