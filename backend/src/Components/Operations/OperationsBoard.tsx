"use client";
import { useQuery } from "@apollo/client/react";
import { GET_USER, type Me } from "@/GraphQL/Queries/userQueries";
import { merchantAccess } from "@/utils/merchantCatalog";
import FunnelPanel from "./FunnelPanel";
import ExceptionsPanel from "./ExceptionsPanel";
import styles from "./workspace.module.css";

export default function OperationsBoard({ arabic }: { arabic: boolean }) {
  const account = useQuery<Me>(GET_USER, { fetchPolicy: "cache-first" });
  const staff = account.error ? null : account.data?.me;
  const sales = staff?.company && staff.permissions?.some(p => p.module === "Sales" && p.name === "View Sales");
  if (!sales) return null;
  const { canEdit } = merchantAccess(staff);
  return <div dir={arabic ? "rtl" : "ltr"} className={styles.board}>
    <div className={styles.panel}><FunnelPanel arabic={arabic} /></div>
    {canEdit && <div className={styles.panel}><ExceptionsPanel arabic={arabic} /></div>}
  </div>;
}
