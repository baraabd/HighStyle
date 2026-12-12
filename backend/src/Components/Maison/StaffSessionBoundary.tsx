"use client";
import { type PropsWithChildren, useEffect, useState } from "react";
import { useQuery } from "@apollo/client";
import { useRouter } from "next/navigation";
import { GET_USER } from "@/GraphQL/Queries/userQueries";
type Permission = { module: string; name: string; id: string };
export default function StaffSessionBoundary({ children }: PropsWithChildren) {
  const router = useRouter();
  const { data, error, loading, refetch } = useQuery(GET_USER, { fetchPolicy: "network-only" });
  const [verified, setVerified] = useState("");
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    if (error) {
      setVerified("");
      const expired = error.graphQLErrors.some(item => ["UNAUTHENTICATED", "FORBIDDEN"].includes(String(item.extensions?.code)));
      if (expired) { try { localStorage.removeItem("userDetail"); } catch (_) {} router.replace("/auth/login"); }
      return;
    }
    if (!data?.me?.id) return;
    const permissions = (data.me.permissions || []).reduce((groups: Record<string, Permission[]>, item: Permission) => {
      (groups[item.module] ||= []).push(item); return groups;
    }, {});
    try { localStorage.setItem("userDetail", JSON.stringify({ ...data.me, permissions })); setVerified(data.me.id); setStorageError(false); }
    catch (_) { setVerified(""); setStorageError(true); }
  }, [data, error, router]);
  if (error || storageError) return <main className="md-studio"><p role="alert">تعذّر التحقق من الحساب أو تخزين إعداداته. Account verification or browser storage unavailable.</p><button type="button" onClick={() => refetch().catch(() => {})}>إعادة المحاولة / Retry</button></main>;
  if (loading || !verified || verified !== data?.me?.id) return <main className="md-studio"><p role="status">جارٍ التحقق من الجلسة… Verifying session…</p></main>;
  return <>{children}</>;
}
