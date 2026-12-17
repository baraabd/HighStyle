import { useState } from "react";
import type { Staff } from "@/GraphQL/Queries/userQueries";

export type StaffProps = { staff?: Staff | null };

export function StaffAvatar({ staff, size }: StaffProps & { size: 50 | 60 }) {
  const [unavailable, setUnavailable] = useState("");
  const photo = staff?.image?.startsWith("/uploads/") ? (process.env.NEXT_PUBLIC_API_URL ?? "") + staff.image : "";
  if (photo && photo !== unavailable) {
    return <img className="rounded-circle" style={{ objectFit: "cover" }} src={photo} alt=""
      width={size} height={size} onError={() => setUnavailable(photo)} />;
  }
  const initials = [staff?.firstname, staff?.lastname]
    .map(name => Array.from(name?.trim() || "")[0]).join("").toUpperCase();
  return <span aria-hidden="true" dir="auto" className="d-inline-flex rounded-circle align-items-center justify-content-center"
    style={{ width: size, height: size, color: "#f5e9d5", background: "#362d22", fontWeight: 600, fontSize: 17 }}>
    {initials || "HS"}
  </span>;
}

export default function UserPanel({ staff }: StaffProps) {
  return <div className="sidebar-user text-center">
    <StaffAvatar staff={staff} size={60} />
    <h6 className="mt-3 f-14">{staff?.firstname} {staff?.lastname}</h6>
    <p>{staff?.role}</p>
  </div>;
}
