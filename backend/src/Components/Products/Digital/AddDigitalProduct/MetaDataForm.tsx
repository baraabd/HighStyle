import { textField } from "@/utils/validation";
import type { DigitalProps } from "./index";
import { useTranslation } from "@/app/i18n/client";
import CommonCardHeader from "@/CommonComponents/CommonCardHeader";
import { useAppSelector } from "@/Redux/Hooks";
import { Card, CardBody, FormGroup, Input, Label } from "reactstrap";

const MetaDataForm = ({ formData, setFormData, errors }: DigitalProps) => {
  const change = textField(setFormData);

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  return (
    <Card>
      <CommonCardHeader title="Meta Data" />
      <CardBody>
        <div className="digital-add needs-validation">
          <FormGroup>
            <Label className="col-form-label pt-0">{t('digital.add_product.Meta Title')}</Label>
            <Input
              id="metaTitle"
              type="text"
              value={formData.metaTitle}
              onChange={change("metaTitle")}
              required
            />
            {errors?.metaTitle && <div className="errorMsg">{errors?.metaTitle}</div>}
          </FormGroup>
          <FormGroup>
            <Label className="col-form-label">{t('digital.add_product.Meta Description')} </Label>
            <textarea
              id="metaDescription"
              rows={4}
              cols={12}
              value={formData.metaDescription}
              onChange={change("metaDescription")}
            ></textarea>
            {errors?.metaDescription && <div className="errorMsg">{errors?.metaDescription}</div>}
          </FormGroup>
        </div>
      </CardBody>
    </Card>
  );
};

export default MetaDataForm;
