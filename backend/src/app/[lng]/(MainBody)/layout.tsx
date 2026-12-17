"use client";
import StaffSessionBoundary from "@/Components/Maison/StaffSessionBoundary";
import Customizer from "@/Layout/Customizer";
import Footer from "@/Layout/Footer";
import Header from "@/Layout/Header";
import RightChatList from "@/Layout/RightChatList";
import Sidebar from "@/Layout/Sidebar";
import { ReactNode } from "react";
import { usePathname } from "next/navigation";

const layout = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname();
  const isArabic = pathname?.startsWith("/ar");
  const gulf = pathname?.endsWith("/sales/gulf");
  return (
    <StaffSessionBoundary><div className="md-admin-shell" data-gulf={gulf || undefined} dir={isArabic ? "rtl" : "ltr"}>
      <div className="page-wrapper">
        <Header />
        <div className="page-body-wrapper">
          <Sidebar />
          <RightChatList />
          <div className="page-body">
            {/* <Outlet /> */}
            {children}
          </div>
          <Footer />
        </div>
      </div>
      {!gulf && <Customizer />}
    </div></StaffSessionBoundary>
  );
};

export default layout;
