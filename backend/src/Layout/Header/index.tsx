import { merchantAccess } from "@/utils/merchantCatalog";
import { useAppDispatch, useAppSelector } from "@/Redux/Hooks";
import { setOpenCloseSidebar } from "@/Redux/LayoutReducer";
import { setLanguage } from "@/Redux/LanguageReducer";
import { fallbackLng, languages } from "@/app/i18n/settings";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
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
  const [mobile, setMobile] = useState(false);
  const tools = useRef<HTMLUListElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const segment = pathname.split("/")[1];
  const currentLanguage = languages.find(code => code === segment) ?? fallbackLng;

  const { data: notificationData } = useQuery<{ getAllNotification: NotificationItem[] }>(GET_ALL_NOTIFICATION);
  const merchantAccount = useQuery<Me>(GET_USER, { fetchPolicy: "cache-first" });
  const { canView } = merchantAccess(merchantAccount.error ? null : merchantAccount.data?.me);

  useEffect(() => {
    dispatch(setLanguage(currentLanguage));
    setNavMenus(false);
    const previous = document.documentElement.lang;
    document.documentElement.lang = currentLanguage;
    return () => { document.documentElement.lang = previous; };
  }, [currentLanguage, dispatch, pathname]);

  useEffect(() => {
    if (mobile && navMenus) tools.current?.querySelector<HTMLElement>("a, button, select")?.focus();
  }, [mobile, navMenus]);

  useEffect(() => {
    const viewport = window.matchMedia("(max-width: 991px)");
    const resize = () => setMobile(viewport.matches);
    const syncFullScreen = () => setFullScreen(Boolean(document.fullscreenElement));
    resize();
    viewport.addEventListener("change", resize);
    document.addEventListener("fullscreenchange", syncFullScreen);
    return () => {
      viewport.removeEventListener("change", resize);
      document.removeEventListener("fullscreenchange", syncFullScreen);
    };
  }, []);

  function goFull() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }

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
                aria-controls="admin-navigation" aria-expanded={mobile ? sidebar : !sidebar}
                className="border-0 bg-transparent p-2"
                onClick={() => dispatch(setOpenCloseSidebar(!sidebar))}
              >
                <AlignLeft aria-hidden />
              </button>
            </div>
          </div>
          <Col className="nav-right ">
            <button ref={trigger} type="button" className="d-lg-none mobile-toggle pull-right border-0 bg-transparent" onClick={() => setNavMenus(!navMenus)}
              aria-label={currentLanguage === "ar" ? "أدوات الحساب" : "Account tools"}
              aria-controls="admin-tools" aria-expanded={navMenus}>
              <MoreHorizontal aria-hidden />
            </button>
            <ul id="admin-tools" ref={tools} className={"nav-menus " + (navMenus ? "open" : "")}
              onKeyDown={event => {
                if (event.key === "Escape" && mobile && navMenus) {
                  setNavMenus(false);
                  trigger.current?.focus();
                }
              }}>
              {canView && <li><Link className="md-header-merchant" href={"/" + currentLanguage + "/merchant"}>{currentLanguage === "ar" ? "بوابة التاجر" : "Merchant portal"}</Link></li>}
              <li>
                <button type="button" className="border-0 bg-transparent text-dark p-2" onClick={goFull}
                  aria-pressed={fullScreen} aria-label={currentLanguage === "ar" ? "ملء الشاشة" : "Full screen"}>
                  <Maximize2 aria-hidden />
                </button>
              </li>
              <li><Language current={currentLanguage} /></li>
              <li className="onhover-dropdown">
                <button type="button" className="border-0 bg-transparent p-2" aria-label={currentLanguage === "ar" ? "الإشعارات" : "Notifications"}>
                  <Bell aria-hidden />
                </button>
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
          </Col>
        </Row>
      </div>
    </Fragment>
  );
};

export default Header;
