import { useAppSelector } from "@/Redux/Hooks";
import { CommonBreadcrumbType } from "@/Types/Layout";
import Link from "next/link";
import { Home } from "react-feather";

const CommonBreadcrumb = ({ title, parent }: CommonBreadcrumbType) => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  return (
    <div className="container-fluid">
      <div className="page-header">
        <div className="row">
          <div className="col-lg-6">
            <div className="page-header-left">
              <h3>
                {title}
                <small>HighStyle</small>
              </h3>
            </div>
          </div>
          <div className="col-lg-6">
            <ol className="breadcrumb pull-right">
              <li className="breadcrumb-item">
                <Link href={`/${i18LangStatus}/dashboard`}>
                  <Home aria-label={i18LangStatus === "ar" ? "الرئيسية" : "Home"} />
                </Link>
              </li>
              <li className="breadcrumb-item">{parent}</li>
              <li className="breadcrumb-item active" aria-current="page">{title}</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CommonBreadcrumb;
