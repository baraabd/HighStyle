import { StaffAvatar, type StaffProps } from "../Sidebar/UserPanel";
import { LOGOUT_USER } from "@/GraphQL/Mutations/authMutations";
import { useAppSelector } from "@/Redux/Hooks";
import { useApolloClient, useMutation } from "@apollo/client/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";

export function useSignOut() {
  const router = useRouter();
  const client = useApolloClient();
  const [logout, { loading }] = useMutation<{ logout: boolean }>(LOGOUT_USER);
  const signOut = async () => {
    try {
      const { data } = await logout();
      if (!data?.logout) throw Error("Sign out failed");
      await client.clearStore();
      router.replace("/auth/login");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Sign out failed"); }
  };
  return { signOut, loading };
}

export default function UserMenu({ staff }: StaffProps) {
  const { signOut, loading } = useSignOut();
  const { i18LangStatus } = useAppSelector(store => store.LangReducer);
  return <li className="onhover-dropdown">
    <Link href={`/${i18LangStatus}/settings/profile`}>
      <span className="visually-hidden">{i18LangStatus === "ar" ? "الملف الشخصي" : "Profile"}</span>
      <StaffAvatar staff={staff} size={50} />
    </Link>
    <ul className="profile-dropdown onhover-show-div p-20 profile-dropdown-hover">
      <li><Link href={`/${i18LangStatus}/settings/profile`}>{i18LangStatus === "ar" ? "الملف الشخصي" : "Profile"}</Link></li>
      <li><button type="button" className="btn btn-link" disabled={loading} onClick={signOut}>{i18LangStatus === "ar" ? "تسجيل الخروج" : "Logout"}</button></li>
    </ul>
  </li>;
}
