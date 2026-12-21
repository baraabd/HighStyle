import { Href } from "@/Constants";
import { MENUITEMS, type MenuItem } from "@/Data/Sidebar";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import UserPanel from "./UserPanel";
import { useQuery } from "@apollo/client/react";
import { usePathname } from "next/navigation";
import { GET_USER, type Me } from "@/GraphQL/Queries/userQueries";
import { merchantAccess } from "@/utils/merchantCatalog";
import { useSignOut } from "../Header/UserMenu";

const Sidebar = () => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { sidebar } = useAppSelector((store) => store.LayoutReducer);
  const { t } = useTranslation(i18LangStatus);
  const [mainmenu, setMainMenu] = useState<MenuItem[]>([]);
  const { signOut, loading } = useSignOut();
  const { data } = useQuery<Me>(GET_USER, { fetchPolicy: "cache-only" });
  const staff = data?.me;
  const pathname = usePathname();

  useEffect(() => {
    const isAdmin = staff?.role === "Admin";
    const { canAdd, canView } = merchantAccess(staff);
    const modules = new Set(staff?.permissions?.map(permission => permission.module));
    const current = pathname.replace(/^\/(ar|en|sv|es|fr|pt)(?=\/)/, "").replace(/^\/merchant-studio$/, "/merchant");
    const copy = (item: MenuItem): MenuItem => {
      const children = item.children
        ?.filter(({ path }) => {
          if (path === "/sales/gulf" || path === "/sales/cj") return isAdmin;
          if (path === "/merchant") return canView;
          if (path === "/products/physical/add-product") return canAdd;
          return true;
        })
        .map(copy);
      return { ...item, children, active: item.path === current || Boolean(children?.some(child => child.active)) };
    };
    setMainMenu(MENUITEMS.filter((item: MenuItem) => modules.has(item.title)).map(copy));
  }, [staff, pathname]);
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
          className="sidebar-header " aria-expanded={Boolean(menuItem.active)}
          href={Href}
          onClick={(event) => {
            event.preventDefault();
            return setNavActive(menuItem);
          }}
        >
          {menuItem.icon && <menuItem.icon />}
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
            onClick={signOut} disabled={loading}
          >
            {menuItem.icon && <menuItem.icon />}
            <span>{t(menuItem.title)}</span>
          </button>
        ) : (
          <Link
            key={i}
            href={`/${i18LangStatus}${menuItem.path}`}
            className={`sidebar-header ${menuItem.active ? "active" : ""}`}
            onClick={() => setNavActive(menuItem)}
          >
            {menuItem.icon && <menuItem.icon />}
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
                <a aria-expanded={Boolean(childrenItem.active)}
                  href={Href}
                  onClick={(event) => {
                    event.preventDefault();
                    return setNavActive(childrenItem);
                  }}
                >
                  <i className="fa fa-circle"></i>
                  {t(childrenItem.title)}{" "}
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
                          {t(childrenSubItem.title)}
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
          <div className="logo-wrapper">
            <Link href={`/${i18LangStatus}/dashboard`} className="md-admin-logo">
              <span className="md-brand-mark">HS</span>
              <span className="md-brand-type">HighStyle<small>MERCHANT / ADMIN</small></span>
            </Link>
          </div>
        </div>
        <div className="sidebar custom-scrollbar">
          <UserPanel staff={staff} />
          <ul className="sidebar-menu">{mainMenu}</ul>
        </div>
      </div>
    </Fragment>
  );
};

export default Sidebar;
