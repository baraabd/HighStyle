import { Fragment, useEffect, useState } from "react";
import { Tab, TabList, TabPanel, Tabs } from "react-tabs";
import Spinner from "@/CommonComponents/Spinner";
import GeneralCouponForm from "./GeneralCouponForm";
import RestrictionForm from "./RestrictionCouponForm";
import UsageForm from "./UsageCouponForm";
import { useMutation, useQuery } from "@apollo/client/react";
import { CREATE_COUPON, UPDATE_COUPON } from '../../../../GraphQL/Mutations/couponMutations';
import { toast } from "react-toastify";
import { useSearchParams } from "next/navigation";
import { GET_COUPON_BY_ID } from "@/GraphQL/Queries/couponQueries";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import { couponSchema, type FormFields, validationErrors } from "@/utils/validation";

type CouponForm = {
  name: string; code: string; startDate: string; endDate: string; allowFreeShipping: boolean;
  quantity: string; discountType: string; discountValue: string; statusActive: boolean;
  restrictionProducts: string[]; maxSpend: string; minSpend: string; perCustomerLimit: string; usageLimit: string;
};
type NumericFields = "quantity" | "discountValue" | "maxSpend" | "minSpend" | "perCustomerLimit" | "usageLimit";
type Coupon = Omit<CouponForm, NumericFields> & Record<NumericFields, number | null>;
export type CouponProps = FormFields<CouponForm>;
const emptyCoupon: CouponForm = {
  name: "", code: "", startDate: "", endDate: "", allowFreeShipping: false, quantity: "0", discountType: "",
  discountValue: "0", statusActive: false, restrictionProducts: [], maxSpend: "", minSpend: "", perCustomerLimit: "", usageLimit: "",
};

function dateInput(value: string) {
  const date = new Date(/^\d+$/.test(value) ? Number(value) : value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : "";
}

const CouponTabs: React.FC = () => {
  const [formData, setFormData] = useState(emptyCoupon);
  const [errors, setErrors] = useState<{ [key: string]: string }>({});

  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [createCoupon] = useMutation<{ createCoupon: { id: string } | null }>(CREATE_COUPON);
  const [updateCoupon] = useMutation<{ updateCoupon: { id: string } | null }>(UPDATE_COUPON);

  const searchParams = useSearchParams();
  const id = searchParams.get("id");

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  const { data: couponByID, refetch, loading: fetching } = useQuery<{ getCouponByID: Coupon | null }>(GET_COUPON_BY_ID, {
    variables: { getCouponByIdId: id },
    skip: !id,
  });

  useEffect(() => {
    const coupon = couponByID?.getCouponByID;
    if (!coupon) { setFormData(emptyCoupon); return; }
    setFormData({
      name: coupon.name, code: coupon.code, startDate: dateInput(coupon.startDate), endDate: dateInput(coupon.endDate),
      allowFreeShipping: coupon.allowFreeShipping, quantity: String(coupon.quantity ?? 0), discountType: coupon.discountType,
      discountValue: String(coupon.discountValue ?? 0), statusActive: coupon.statusActive, restrictionProducts: coupon.restrictionProducts,
      minSpend: String(coupon.minSpend ?? ""), maxSpend: String(coupon.maxSpend ?? ""),
      perCustomerLimit: String(coupon.perCustomerLimit ?? ""), usageLimit: String(coupon.usageLimit ?? ""),
    });
  }, [couponByID]);

  const handleNext = () => setSelectedIndex(index => Math.min(2, index + 1));

  const handleSave = async () => {
    setErrors({});
    setLoading(true);
    try {
      await couponSchema.validate(formData, { abortEarly: false, context: { editing: Boolean(id) } });
      const input = {
        ...formData, quantity: Number(formData.quantity), discountValue: Number(formData.discountValue),
        minSpend: Number(formData.minSpend), maxSpend: Number(formData.maxSpend),
        usageLimit: Number(formData.usageLimit), perCustomerLimit: Number(formData.perCustomerLimit),
      };
      if (id) {
        const { data } = await updateCoupon({ variables: { updateCouponId: id, input } });
        if (!data?.updateCoupon?.id) throw new Error("Save failed");
        await refetch();
      } else {
        const { data } = await createCoupon({ variables: { input } });
        if (!data?.createCoupon?.id) throw new Error("Save failed");
        setFormData(emptyCoupon);
      }
      setSelectedIndex(0);
      toast.success(id ? "Coupon updated" : "Coupon created");
    } catch (error) {
      const fields = validationErrors(error);
      if (fields) {
        setErrors(fields);
        const first = Object.keys(fields)[0];
        setSelectedIndex(["restrictionProducts", "minSpend", "maxSpend"].includes(first) ? 1 :
          ["usageLimit", "perCustomerLimit"].includes(first) ? 2 : 0);
      } else toast.error(error instanceof Error ? error.message : "Coupon could not be saved");
    } finally {
      setLoading(false);
    }
  };

  if (fetching) {
    return <div className="d-flex justify-content-center py-5">
      <Spinner style={{ color: '#ff8084' }} />
    </div>;
  }

  return (
    <Fragment>
      <Tabs selectedIndex={selectedIndex} onSelect={(index) => setSelectedIndex(index)}>
        <TabList className="nav nav-tabs tab-coupon">
          <Tab className={`nav-link ${selectedIndex === 0 ? "active" : ""}`}>{t("coupon.addcoupon.general")}</Tab>
          <Tab className={`nav-link ${selectedIndex === 1 ? "active" : ""}`}>{t("coupon.addcoupon.restriction")}</Tab>
          <Tab className={`nav-link ${selectedIndex === 2 ? "active" : ""}`}>{t("coupon.addcoupon.usage")}</Tab>
        </TabList>
        <TabPanel>
          <div className="tab-pane fade active show">
            <GeneralCouponForm formData={formData} setFormData={setFormData} errors={errors} />
          </div>
        </TabPanel>
        <TabPanel>
          <RestrictionForm formData={formData} setFormData={setFormData} errors={errors} />
        </TabPanel>
        <TabPanel>
          <UsageForm formData={formData} setFormData={setFormData} errors={errors} />
        </TabPanel>
      </Tabs>
      <div className="pull-right">
        {selectedIndex < 2 ? (
          <button className="btn btn-secondary" type="button" onClick={handleNext} disabled={loading}>{t("coupon.addcoupon.next")}</button>
        ) : (
          <button className="btn btn-secondary" type="button" onClick={handleSave} disabled={loading}>
            {loading ? <Spinner size="sm" color="light" /> : t("coupon.addcoupon.save")}
          </button>
        )}
      </div>
    </Fragment>
  );
};

export default CouponTabs;
