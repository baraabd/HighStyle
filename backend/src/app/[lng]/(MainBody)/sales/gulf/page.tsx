import GulfOperations from "@/Components/Sales/Gulf";
import { notFound } from "next/navigation";

export default function GulfPage() {
  if (process.env.NEXT_PUBLIC_GULF_ENABLED !== "true") notFound();
  return <GulfOperations />;
}
