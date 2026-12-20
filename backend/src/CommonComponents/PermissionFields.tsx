import { useQuery } from "@apollo/client/react";
import { GET_ALL_PERMISSIONS, groupPermissions, type Permission } from "@/GraphQL/Queries/userQueries";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import type { FormFields } from "@/utils/validation";

export default function PermissionFields<T extends { allowedPermissions: string[] }>({
  formData: { allowedPermissions: selected }, setFormData,
}: Pick<FormFields<T>, "formData" | "setFormData">) {
  function onChange(allowedPermissions: string[]) {
    setFormData(previous => ({ ...previous, allowedPermissions }));
  }
  const language = useAppSelector(store => store.LangReducer.i18LangStatus);
  const { t } = useTranslation(language);
  const { data, loading, error } = useQuery<{ permissions: Permission[] }>(GET_ALL_PERMISSIONS);
  if (loading) return <p role="status">{language === "ar" ? "تحميل الصلاحيات…" : "Loading permissions…"}</p>;
  if (error) return <p role="alert">{t("vendors.create_vendor.errorLoadingPermissions")}</p>;
  const permissions = groupPermissions(data?.permissions);
  return <div className="permission-block">
    {Object.entries(permissions).map(([name, group]) =>
      <div key={name} className="attribute-blocks">
        <h5 className="f-w-600 mb-3">{name}</h5>
        {group.map(({ id, name }) => <fieldset key={id} className="row mb-3">
          <legend className="col-sm-4 fs-6">{name}</legend>
          <div className="col-sm-8 d-flex gap-4">
            {["allow", "deny"].map(value => <label className="form-label" key={value}>
              <input
                className="form-check-input"
                type="radio"
                name={"permission-" + id}
                checked={selected.includes(id) === (value === "allow")}
                onChange={() => onChange(value === "allow" ? [...selected, id] : selected.filter(item => item !== id))}
              />
              {" "}{t("user.create_user.permission." + value)}
            </label>)}
          </div>
        </fieldset>)}
      </div>)}
  </div>;
}
