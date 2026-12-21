import { notFound } from "next/navigation";
import CjOperations from "@/Components/Sales/Cj";

export default async function CjPage({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  if (process.env.NEXT_PUBLIC_CJ_ENABLED !== "true") notFound();
  const { order } = await searchParams;
  return <CjOperations orderId={typeof order === "string" && /^[a-f0-9]{24}$/.test(order) ? order : undefined} />;
}
