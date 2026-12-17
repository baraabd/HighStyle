"use client";
import StaffSessionBoundary from "@/Components/Maison/StaffSessionBoundary";
import Customizer from "@/Layout/Customizer";
import Footer from "@/Layout/Footer";
import Header from "@/Layout/Header";
import Sidebar from "@/Layout/Sidebar";
import { ReactNode } from "react";
import { usePathname } from "next/navigation";

const layout = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname();
  const isArabic = pathname?.startsWith("/ar");
  const gulf = pathname?.endsWith("/sales/gulf");
  const merchant = /\/merchant(?:-studio)?$/.test(pathname);
  return (
    <StaffSessionBoundary><div className="md-admin-shell" data-gulf={gulf || undefined} data-merchant={merchant || undefined} dir={isArabic ? "rtl" : "ltr"}>
      <div className="page-wrapper">
        <a className="md-skip visually-hidden-focusable" href="#admin-content">
          {isArabic ? "انتقل إلى المحتوى" : "Skip to content"}
        </a>
        <Header />
        <div className="page-body-wrapper">
          <Sidebar />
          <div id="admin-content" tabIndex={-1} className="page-body">
            {children}
          </div>
          <Footer />
        </div>
      </div>
      {!gulf && !merchant && <Customizer />}
    </div></StaffSessionBoundary>
  );
};

export default layout;
