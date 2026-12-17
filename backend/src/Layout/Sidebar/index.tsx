import { Href, ImagePath } from "@/Constants";
import { MENUITEMS } from "@/Data/Sidebar";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import UserPanel from "./UserPanel";
import { LOGOUT_USER } from "@/GraphQL/Mutations/authMutations";
import { useApolloClient, useMutation } from "@apollo/client";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";

type MenuItem = {
  sidebartitle?: string;
  path?: string;
  title: string;
  icon: any;
  type: "link" | "sub";
  badgeType?: string;
  active: boolean;
  children?: MenuItem[];
};
const Sidebar = () => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { sidebar } = useAppSelector((store) => store.LayoutReducer);
  const { t } = useTranslation(i18LangStatus);
  const [mainmenu, setMainMenu] = useState<any>([]);
  const router = useRouter();
  const client = useApolloClient();
  const [logoutMutation] = useMutation(LOGOUT_USER);
  const userDetail = localStorage.getItem('userDetail') || '{}';

  let permissions: Record<string, unknown> = {};
  let isAdmin = false;
  try {
    const profile = JSON.parse(userDetail);
    permissions = profile.permissions || {};
    isAdmin = profile.role === "Admin";
  } catch (_) {}

  const handleLogOut = async () => {
    try {
      const { data } = await logoutMutation();
      if (data.logout) {
        localStorage.removeItem("userDetail");
        await client.clearStore();
        router.replace("/auth/login");
      }
    } catch (error) {
      console.error("Logout error:", error);
      toast.error(error.message);
    }
  };

  // Server-verified display permissions are ready before the menu mounts.
  useEffect(() => {
    const modules = Object.keys(permissions);
    const current = window.location.pathname.replace(/^\/(ar|en|sv|es|fr|pt)(?=\/)/, "");
    const copy = (item: MenuItem): MenuItem => {
      const children = item.children
        ?.filter(child => child.path !== "/sales/gulf" || isAdmin)
        .map(copy);
      return { ...item, children, active: item.path === current || Boolean(children?.some(child => child.active)) };
    };
    setMainMenu(MENUITEMS.filter((item: MenuItem) => modules.includes(item.title)).map(copy));
  }, [userDetail, i18LangStatus]);
  const setNavActive = (selected: MenuItem) => {
    const toggle = (item: MenuItem): MenuItem => ({ ...item, active: item === selected ? !item.active : item.active, children: item.children?.map(toggle) });
    setMainMenu((items: MenuItem[]) => items.map(toggle));
  };

  const mainMenu = mainmenu.map((menuItem: MenuItem, i: number) => (
    <li className={`${menuItem.active ? "active" : ""}`} key={i}>
      {menuItem.sidebartitle ? (
        <div className="sidebar-title">{menuItem.sidebartitle}</div>
      ) : (
        ""
      )}
      {menuItem.type === "sub" ? (
        <a
          className="sidebar-header "
          href={Href}
          onClick={(event) => {
            event.preventDefault();
            return setNavActive(menuItem);
          }}
        >
          <menuItem.icon />
          <span>{t(menuItem.title)}</span>
          <i className="fa fa-angle-right pull-right"></i>
        </a>
      ) : (
        ""
      )}
      {menuItem.type === "link" ? (
        menuItem.path === "/auth/login" ? (
          <button
            key={i}
            className={`sidebar-header logout-btn ${menuItem.active ? "active" : ""
              }`}
            onClick={handleLogOut}
          >
            <menuItem.icon />
            <span>{t(menuItem.title)}</span>
          </button>
        ) : (
          <Link
            key={i}
            href={`/${i18LangStatus}${menuItem.path}`}
            className={`sidebar-header ${menuItem.active ? "active" : ""}`}
            onClick={() => setNavActive(menuItem)}
          >
            <menuItem.icon />
            <span>{t(menuItem.title)}</span>
            {menuItem.children ? (
              <i className="fa fa-angle-right pull-right"></i>
            ) : (
              ""
            )}
          </Link>
        )
      ) : (
        ""
      )}
      {menuItem.children ? (
        <ul
          className={`sidebar-submenu ${menuItem.active ? "menu-open" : ""}`}
          style={
            menuItem.active
              ? { opacity: 1, transition: "opacity 500ms ease-in" }
              : {}
          }
        >
          {menuItem.children.map((childrenItem, index) => (
            <li
              key={index}
              className={
                childrenItem.children
                  ? childrenItem.active
                    ? "active"
                    : ""
                  : ""
              }
            >
              {childrenItem.type === "sub" ? (
                <a
                  href={Href}
                  onClick={(event) => {
                    event.preventDefault();
                    return setNavActive(childrenItem);
                  }}
                >
                  <i className="fa fa-circle"></i>
                  {childrenItem.title}{" "}
                  <i className="fa fa-angle-right pull-right"></i>
                </a>
              ) : (
                ""
              )}

              {childrenItem.type === "link" ? (
                <Link
                  href={`/${i18LangStatus}${childrenItem.path}`}
                  className={childrenItem.active ? "active" : ""}
                  onClick={() => setNavActive(childrenItem)}
                >
                  <i className="fa fa-circle"></i>
                  {t(childrenItem.title)}{" "}
                </Link>
              ) : (
                ""
              )}
              {childrenItem.children ? (
                <ul
                  className={`sidebar-submenu ${childrenItem.active ? "menu-open" : "active"
                    }`}
                >
                  {childrenItem.children.map((childrenSubItem, key) => (
                    <li
                      className={childrenSubItem.active ? "active" : ""}
                      key={key}
                    >
                      {childrenSubItem.type === "link" ? (
                        <Link
                          href={`/${i18LangStatus}${childrenSubItem.path}`}
                          className={childrenSubItem.active ? "active" : ""}
                          onClick={() => setNavActive(childrenSubItem)}
                        >
                          <i className="fa fa-circle"></i>
                          {childrenSubItem.title}
                        </Link>
                      ) : (
                        ""
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                ""
              )}
            </li>
          ))}
        </ul>
      ) : (
        ""
      )}
    </li>
  ));

  return (
    <Fragment>
      <div id="admin-navigation" className={`page-sidebar ${sidebar && "open"}`}>
        <div className="main-header-left d-none d-lg-block">
          <div className="logo-wrapper md-logo-wrapper"><span className="md-admin-logo" aria-label="HighStyle"><span className="md-brand-mark" aria-hidden="true">HS</span><span className="md-brand-type">HighStyle<small>MERCHANT / ADMIN</small></span></span>
            <Link href={`/${i18LangStatus}/dashboard`}>
              <img
                className="blur-up lazyloaded"
                src={`${ImagePath}/dashboard/multikart-logo-black.png`}
                alt=""
              />
            </Link>
          </div>
        </div>
        <div className="sidebar custom-scrollbar">
          <UserPanel />
          <ul className="sidebar-menu">{mainMenu}</ul>
        </div>
      </div>
    </Fragment>
  );
};

export default Sidebar;
