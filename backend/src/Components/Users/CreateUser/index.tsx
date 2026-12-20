import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import CommonCardHeader from "@/CommonComponents/CommonCardHeader";
import { Fragment } from "react";
import UserTabs from "./UserTabs";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

const CreateUser = () => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);
  return (
    <Fragment>
      <CommonBreadcrumb title={t("user.userlist.create_user")} parent={t("user.userlist.users")} />
      <div className="container-fluid">
        <div className="row">
          <div className="col-sm-12">
            <div className="card">
              <CommonCardHeader title={t("user.create_user.title")} />
              <div className="card-body">
                <UserTabs />
              </div>
            </div>
          </div>
        </div>
      </div>
    </Fragment>
  );
};

export default CreateUser;
