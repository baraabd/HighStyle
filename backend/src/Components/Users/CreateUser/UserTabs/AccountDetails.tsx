import { textField } from "@/utils/validation";
import type { Errors, UserFields } from "./index";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

interface AccountDetailsProps {
  formData: UserFields;
  setFormData: React.Dispatch<React.SetStateAction<UserFields>>;
  handleSubmit: React.FormEventHandler<HTMLFormElement>;
  errors: Errors;
}

const AccountDetails: React.FC<AccountDetailsProps> = ({ formData, setFormData, handleSubmit, errors }) => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  const change = textField(setFormData);

  return (
    <form className="needs-validation user-add" onSubmit={handleSubmit}>
      <h4>{t("user.create_user.account.accountDetails")}</h4>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">* {t("user.create_user.account.firstName")}</label>
          </div>
          <div className="col-md-7 col-xl-8">
            <input
              className="form-control"
              id="firstName"
              type="text"
              required
              value={formData.firstName || ""}
              onChange={change("firstName")}
            />
            {errors.firstName && <div className="errorMsg">{errors.firstName}</div>}
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">* {t("user.create_user.account.lastName")}</label>
          </div>
          <div className="col-md-7 col-xl-8">
            <input
              className="form-control"
              id="lastName"
              type="text"
              required
              value={formData.lastName || ""}
              onChange={change("lastName")}
            />
            {errors.lastName && <div className="errorMsg">{errors.lastName}</div>}
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">* {t("user.create_user.account.email")}</label>
          </div>
          <div className="col-md-7 col-xl-8">
            <input
              className="form-control"
              id="email"
              type="email"
              required
              value={formData.email || ""}
              onChange={change("email")}
            />
            {errors.email && <div className="errorMsg">{errors.email}</div>}
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">* {t("user.create_user.account.password")}</label>
          </div>
          <div className="col-md-7 col-xl-8">
            <input
              className="form-control"
              id="password"
              type="password"
              required
              value={formData.password || ""}
              onChange={change("password")}
            />
            {errors.password && <div className="errorMsg">{errors.password}</div>}
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">* {t("user.create_user.account.confirmPassword")}</label>
          </div>
          <div className="col-md-7 col-xl-8">
            <input
              className="form-control"
              id="confirmPassword"
              type="password"
              required
              value={formData.confirmPassword || ""}
              onChange={change("confirmPassword")}
            />
            {errors.confirmPassword && <div className="errorMsg">{errors.confirmPassword}</div>}
          </div>
        </div>
      </div>
    </form>
  );
};

export default AccountDetails;
