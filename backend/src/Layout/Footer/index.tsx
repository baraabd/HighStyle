"use client";
import { useAppSelector } from "@/Redux/Hooks";

export default function Footer() {
  const sidebar = useAppSelector(store => store.LayoutReducer.sidebar);
  return <footer className={`footer${sidebar ? " open" : ""}`}>
    <p className="mb-0 footer-copyright"><bdi>© {new Date().getFullYear()} HighStyle</bdi></p>
  </footer>;
}
