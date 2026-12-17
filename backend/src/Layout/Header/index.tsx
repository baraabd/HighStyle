import { Href } from "@/Constants";
import { useAppDispatch, useAppSelector } from "@/Redux/Hooks";
import { setOpenCloseSidebar } from "@/Redux/LayoutReducer";
import { setLanguage } from "@/Redux/LanguageReducer";
import { fallbackLng, languages } from "@/app/i18n/settings";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { AlignLeft, Bell, Maximize2, MoreHorizontal } from "react-feather";
import { Badge, Col, Row } from "reactstrap";
import Language from "./Language";
import Notification, { type NotificationItem } from "./Notification";
import UserMenu from "./UserMenu";
import { GET_ALL_NOTIFICATION } from "@/GraphQL/Queries/notificationQueries";
import { useQuery } from "@apollo/client";
import { GET_USER, type Me } from "@/GraphQL/Queries/userQueries";
import Link from "next/link";

const Header = () => {
  const { sidebar } = useAppSelector((store) => store.LayoutReducer);
  const dispatch = useAppDispatch();
  const pathname = usePathname();

  const [fullScreen, setFullScreen] = useState(false);
  const [navMenus, setNavMenus] = useState(false);
  const segment = pathname.split("/")[1];
  const currentLanguage = languages.find(code => code === segment) ?? fallbackLng;

  const { data: notificationData } = useQuery<{ getAllNotification: NotificationItem[] }>(GET_ALL_NOTIFICATION);
  const merchantAccount = useQuery<Me>(GET_USER, { fetchPolicy: "cache-first" });
  const merchantAccess = !merchantAccount.error && !!merchantAccount.data?.me?.company && (merchantAccount.data?.me?.permissions || []).some((p: { module?: string; name?: string }) => p.module === "Products" && ["Add Products", "Edit Products", "Delete Products"].includes(p.name || ""));

  useEffect(() => {
    dispatch(setLanguage(currentLanguage));
    const previous = document.documentElement.lang;
    document.documentElement.lang = currentLanguage;
    return () => { document.documentElement.lang = previous; };
  }, [currentLanguage, dispatch]);

  const goFull = (isFullScreen: boolean) => {
    setFullScreen(isFullScreen);
    if (isFullScreen) {
      document.documentElement.requestFullscreen();
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  const toggle = () => {
    setNavMenus(!navMenus);
  };

  return (
    <Fragment>
      <div className={`page-main-header ${sidebar && "open"}`}>
        <Row className="main-header-right">
          <div className="main-header-left d-lg-none col-auto">
            <div className="logo-wrapper md-logo-wrapper"><span className="md-admin-logo" aria-label="HighStyle"><span className="md-brand-mark" aria-hidden="true">HS</span><span className="md-brand-type">HighStyle<small>MERCHANT / ADMIN</small></span></span>
            </div>
          </div>
          <div className="mobile-sidebar col-auto p-0">
            <div className="media-body text-end switch-sm">
              <button
                type="button"
                aria-label={currentLanguage === "ar" ? "إظهار أو إخفاء القائمة" : "Toggle navigation"}
                aria-controls="admin-navigation"
                className="border-0 bg-transparent p-2"
                onClick={() => dispatch(setOpenCloseSidebar(!sidebar))}
              >
                <AlignLeft aria-hidden />
              </button>
            </div>
          </div>
          <Col className="nav-right ">
            <ul className={"nav-menus " + (navMenus ? "open" : "")}>
              {merchantAccess && <li><Link className="md-header-merchant" href={"/" + currentLanguage + "/merchant"}>{currentLanguage === "ar" ? "بوابة التاجر" : "Merchant portal"}</Link></li>}
              <li>
                <a onClick={() => goFull(!fullScreen)} className="text-dark" href={Href}>
                  <Maximize2 />
                </a>
              </li>
              <li><Language current={currentLanguage} /></li>
              <li className="onhover-dropdown">
                <Bell />
                <Badge
                  color="primary"
                  pill
                  className=" rounded-pill badge-primary pull-right notification-badge"
                >
                  {notificationData?.getAllNotification?.length}
                </Badge>
                <span className="dot"></span>
                <Notification items={notificationData?.getAllNotification} />
              </li>
              <UserMenu staff={merchantAccount.data?.me} />
            </ul>
            <div className="d-lg-none mobile-toggle pull-right" onClick={toggle}>
              <MoreHorizontal />
            </div>
          </Col>
        </Row>
      </div>
    </Fragment>
  );
};

export default Header;
