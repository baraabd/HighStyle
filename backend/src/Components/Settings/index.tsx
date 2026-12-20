import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import UserPanel from "@/Layout/Sidebar/UserPanel";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import { useQuery } from "@apollo/client/react";
import { GET_USER, type Me } from "@/GraphQL/Queries/userQueries";

export default function Profile() {
  const language = useAppSelector(store => store.LangReducer.i18LangStatus);
  const { t } = useTranslation(language);
  const { data } = useQuery<Me>(GET_USER, { fetchPolicy: "cache-only" });
  const staff = data?.me;
  const fields = [
    [t("settings.firstName"), staff?.firstname],
    [t("settings.lastName"), staff?.lastname],
    [t("settings.email"), staff?.email],
    [t("settings.company"), staff?.company],
  ];
  return <>
    <CommonBreadcrumb title={t("settings.profile")} parent={t("settings.settings")} />
    <section className="card card-body">
      <UserPanel staff={staff} />
      <dl className="mt-4">
        {fields.map(([name, value]) => <div key={name} className="row border-top py-3">
          <dt className="col-md-4">{name}</dt>
          <dd className="col-md-8 mb-0 text-break"><bdi>{value || "—"}</bdi></dd>
        </div>)}
      </dl>
    </section>
  </>;
}
