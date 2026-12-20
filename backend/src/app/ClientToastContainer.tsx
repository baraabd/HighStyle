"use client";

import dynamic from "next/dynamic";

// Keep notification UI and its injected stylesheet out of the server layout.
const ToastContainer = dynamic(
  () => import("react-toastify").then(({ ToastContainer }) => ToastContainer),
  { ssr: false },
);

export default function ClientToastContainer() {
  return <ToastContainer />;
}
