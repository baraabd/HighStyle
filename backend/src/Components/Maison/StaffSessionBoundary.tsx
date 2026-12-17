"use client";
import { type PropsWithChildren, useEffect } from "react";
import { useQuery } from "@apollo/client";
import { useRouter } from "next/navigation";
import { isAccessDenied, GET_USER, type Me } from "@/GraphQL/Queries/userQueries";

export default function StaffSessionBoundary({ children }: PropsWithChildren) {
  const router = useRouter();
  const { data, error, loading, refetch } = useQuery<Me>(GET_USER, { fetchPolicy: "network-only" });
  useEffect(() => {
    // Drop legacy browser profiles. Only the server-verified session can populate the menu.
    try { localStorage.removeItem("userDetail"); } catch { /* Storage is optional. */ }
    if (error?.graphQLErrors.some(isAccessDenied)) {
      router.replace("/auth/login");
    }
  }, [error, router]);

  if (loading) return <main className="md-studio"><p role="status">جارٍ التحقق من الجلسة… Verifying session…</p></main>;
  if (error || !data?.me?.id) return <main className="md-studio">
    <p role="alert">تعذّر التحقق من الحساب. Account verification failed.</p>
    <button type="button" onClick={() => refetch().catch(() => undefined)}>إعادة المحاولة / Retry</button>
  </main>;
  return <>{children}</>;
}
