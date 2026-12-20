import type { DigitalProps } from "./index";
import { useTranslation } from "@/app/i18n/client";
import CommonCardHeader from "@/CommonComponents/CommonCardHeader";
import { useAppSelector } from "@/Redux/Hooks";
import MDEditor from "@uiw/react-md-editor";

const DescriptionForm = ({ formData, setFormData, errors }: DigitalProps) => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  const onChange = (value: string | undefined) => setFormData(previous => ({ ...previous, description: value ?? "" }));

  return (
    <div className="card">
      <CommonCardHeader title={t("digital.add_product.Add Description")} />
      <div className="card-body">
        <div className="digital-add needs-validation">
          <div className="mb-0">
            <div className="description-sm">
              <MDEditor value={formData.description} onChange={onChange} />
              {errors?.description && <div className="errorMsg">{errors?.description}</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DescriptionForm;
