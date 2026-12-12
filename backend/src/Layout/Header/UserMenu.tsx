import { ImagePath } from "@/Constants";
import { LOGOUT_USER } from "@/GraphQL/Mutations/authMutations";
import { useAppSelector } from "@/Redux/Hooks";
import { useApolloClient, useMutation } from "@apollo/client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";

export default function UserMenu() {
  const router = useRouter();
  const client = useApolloClient();
  const { i18LangStatus } = useAppSelector(store => store.LangReducer);
  const [logout, { loading }] = useMutation(LOGOUT_USER);
  const signOut = async () => {
    try {
      const { data } = await logout();
      if (!data?.logout) throw Error("Sign out failed");
      localStorage.removeItem("userDetail");
      await client.clearStore();
      router.replace("/auth/login");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Sign out failed"); }
  };
  return <li className="onhover-dropdown">
    <div className="media align-items-center"><img className="align-self-center pull-right img-50 rounded-circle" src={`${ImagePath}/dashboard/man.png`} alt="Account" /></div>
    <ul className="profile-dropdown onhover-show-div p-20 profile-dropdown-hover">
      <li><Link href={`/${i18LangStatus}/settings/profile`}>Edit Profile</Link></li>
      <li><button type="button" className="btn btn-link" disabled={loading} onClick={signOut}>Logout</button></li>
    </ul>
  </li>;
}
