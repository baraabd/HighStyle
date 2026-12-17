import { textField } from "@/utils/validation";
import type { Errors, UserFields } from "./index";
import { Form, FormGroup, Input, Label, Row, Col } from "reactstrap";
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
    <Form className="needs-validation user-add" onSubmit={handleSubmit}>
      <h4>{t("user.create_user.account.accountDetails")}</h4>
      <FormGroup>
        <Row>
          <Col xl="3" md="4">
            <Label>* {t("user.create_user.account.firstName")}</Label>
          </Col>
          <Col xl="8" md="7">
            <Input
              id="firstName"
              type="text"
              required
              value={formData.firstName || ""}
              onChange={change("firstName")}
            />
            {errors.firstName && <div className="errorMsg">{errors.firstName}</div>}
          </Col>
        </Row>
      </FormGroup>
      <FormGroup>
        <Row>
          <Col xl="3" md="4">
            <Label>* {t("user.create_user.account.lastName")}</Label>
          </Col>
          <Col xl="8" md="7">
            <Input
              id="lastName"
              type="text"
              required
              value={formData.lastName || ""}
              onChange={change("lastName")}
            />
            {errors.lastName && <div className="errorMsg">{errors.lastName}</div>}
          </Col>
        </Row>
      </FormGroup>
      <FormGroup>
        <Row>
          <Col xl="3" md="4">
            <Label>* {t("user.create_user.account.email")}</Label>
          </Col>
          <Col xl="8" md="7">
            <Input
              id="email"
              type="email"
              required
              value={formData.email || ""}
              onChange={change("email")}
            />
            {errors.email && <div className="errorMsg">{errors.email}</div>}
          </Col>
        </Row>
      </FormGroup>
      <FormGroup>
        <Row>
          <Col xl="3" md="4">
            <Label>* {t("user.create_user.account.password")}</Label>
          </Col>
          <Col xl="8" md="7">
            <Input
              id="password"
              type="password"
              required
              value={formData.password || ""}
              onChange={change("password")}
            />
            {errors.password && <div className="errorMsg">{errors.password}</div>}
          </Col>
        </Row>
      </FormGroup>
      <FormGroup>
        <Row>
          <Col xl="3" md="4">
            <Label>* {t("user.create_user.account.confirmPassword")}</Label>
          </Col>
          <Col xl="8" md="7">
            <Input
              id="confirmPassword"
              type="password"
              required
              value={formData.confirmPassword || ""}
              onChange={change("confirmPassword")}
            />
            {errors.confirmPassword && <div className="errorMsg">{errors.confirmPassword}</div>}
          </Col>
        </Row>
      </FormGroup>
    </Form>
  );
};

export default AccountDetails;
