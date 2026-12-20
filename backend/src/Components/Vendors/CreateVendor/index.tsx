import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import PermissionFields from "@/CommonComponents/PermissionFields";
import { useMutation, useQuery } from "@apollo/client/react";
import { Fragment, useEffect, useState } from "react";
import { Tab, TabList, TabPanel, Tabs } from "react-tabs";
import { CREATE_VENDOR, UPDATE_VENDOR } from "../../../GraphQL/Mutations/vendorMutations";
import { toast } from "react-toastify";
import { useSearchParams } from "next/navigation";
import { VENDOR_BY_ID } from "@/GraphQL/Queries/vendorQueries";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import { textField, vendorSchema, editVendorSchema, validationErrors } from "@/utils/validation";

interface FormData {
  name: string;
  businessType: string;
  email: string;
  address: string;
  contactNumber: string;
  password: string;
  confirmPassword: string;
  allowedPermissions: string[];
}

const CreateVendors = () => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);
  const [activeTab, setActiveTab] = useState(0);
  const [formData, setFormData] = useState<FormData>({
    name: "",
    businessType: "",
    email: "",
    address: "",
    contactNumber: "",
    password: "",
    confirmPassword: "",
    allowedPermissions: [],
  });

  const [errors, setErrors] = useState<{ [key: string]: string }>({});

  const [createVendor] = useMutation<{ createVendor: { id: string } | null }>(CREATE_VENDOR);
  const [updateVendor] = useMutation<{ updateVendor: { id: string } | null }>(UPDATE_VENDOR);

  const searchParams = useSearchParams();
  const id = searchParams.get("id");

  const { data: vendorByID, refetch } = useQuery<{ vendorById: (Pick<FormData, "name" | "email" | "businessType" | "address" | "contactNumber"> & { permissions: string[] }) | null }>(VENDOR_BY_ID, {
    variables: { vendorId: id },
    skip: !id,
  });

  useEffect(() => {
    if (vendorByID) {
      setFormData({
        name: vendorByID?.vendorById?.name ?? "",
        businessType: vendorByID?.vendorById?.businessType ?? "",
        email: vendorByID?.vendorById?.email ?? "",
        address: vendorByID?.vendorById?.address ?? "",
        contactNumber: vendorByID?.vendorById?.contactNumber ?? "",
        password: "",
        confirmPassword: "",
        allowedPermissions: vendorByID?.vendorById?.permissions ?? [],
      });
    }
  }, [vendorByID]);

  const change = textField(setFormData);

  const handleSave = async () => {
    setErrors({});
    try {
      const schema = id && !formData.password && !formData.confirmPassword ? editVendorSchema : vendorSchema;
      await schema.validate(formData, { abortEarly: false });
      const { name, address, businessType, contactNumber, email, password, allowedPermissions } = formData;
      const variables = { input: { name, address, businessType, contactNumber, email }, permissions: allowedPermissions, password: password || undefined };
      if (id) {
        const { data } = await updateVendor({ variables: { ...variables, updateVendorId: id } });
        if (!data?.updateVendor?.id) throw new Error("Save failed");
        await refetch();
      } else {
        const { data } = await createVendor({ variables });
        if (!data?.createVendor?.id) throw new Error("Save failed");
        setFormData({ name: "", businessType: "", email: "", address: "", contactNumber: "", password: "", confirmPassword: "", allowedPermissions: [] });
      }
      setActiveTab(0);
      toast.success(id ? "Vendor updated" : "Vendor created");
    } catch (error) {
      const fields = validationErrors(error);
      if (fields) { setErrors(fields); setActiveTab(0); }
      else toast.error(error instanceof Error ? error.message : "Vendor could not be saved");
    }
  };

  return (
    <Fragment>
      <CommonBreadcrumb title={t("vendors.create_vendor.addVendor")} parent={t("vendors.create_vendor.vendors")} />
      <div className="container-fluid">
        <Tabs selectedIndex={activeTab} onSelect={(index) => setActiveTab(index)}>
          <TabList className="nav nav-tabs tab-coupon">
            <Tab className="nav-link">{t("vendors.create_vendor.account")}</Tab>
            <Tab className="nav-link">{t("vendors.create_vendor.permission")}</Tab>
          </TabList>

          <TabPanel>
            <form className="needs-validation user-add">
              <h4>{t("vendors.create_vendor.accountDetails")}</h4>
              <div className="mb-3">
                <div className="row">
                  <div className="col-md-4 col-xl-3">
                    <label className="form-label">* {t("vendors.create_vendor.name")}</label>
                  </div>
                  <div className="col-md-7 col-xl-8">
                    <input
                      className="form-control"
                      id="name"
                      type="text"
                      required
                      value={formData.name}
                      onChange={change("name")}
                    />
                    {errors.name && <div className="errorMsg">{errors.name}</div>}
                  </div>
                </div>
              </div>

              <div className="mb-3">
                <div className="row">
                  <div className="col-md-4 col-xl-3">
                    <label className="form-label">* {t("vendors.create_vendor.businessType")}</label>
                  </div>
                  <div className="col-md-7 col-xl-8">
                    <select
                      className="form-select"
                      id="businessType"
                      name="businessType"
                      value={formData.businessType}
                      onChange={change("businessType")}
                    >
                      <option value="" disabled>
                        {t("vendors.create_vendor.selectType")}
                      </option>
                      <option value="Physical">{t("vendors.create_vendor.physical")}</option>
                      <option value="Digital">{t("vendors.create_vendor.digital")}</option>
                    </select>
                    {errors.businessType && <div className="errorMsg">{errors.businessType}</div>}
                  </div>
                </div>
              </div>

              <div className="mb-3">
                <div className="row">
                  <div className="col-md-4 col-xl-3">
                    <label className="form-label">* {t("vendors.create_vendor.address")}</label>
                  </div>
                  <div className="col-md-7 col-xl-8">
                    <input
                      className="form-control"
                      id="address"
                      type="text"
                      required
                      value={formData.address}
                      onChange={change("address")}
                    />
                    {errors.address && <div className="errorMsg">{errors.address}</div>}
                  </div>
                </div>
              </div>

              <div className="mb-3">
                <div className="row">
                  <div className="col-md-4 col-xl-3">
                    <label className="form-label">* {t("vendors.create_vendor.contactNumber")}</label>
                  </div>
                  <div className="col-md-7 col-xl-8">
                    <input
                      className="form-control"
                      id="contactNumber"
                      type="text"
                      required
                      value={formData.contactNumber}
                      onChange={change("contactNumber")}
                      max="10"
                    />
                    {errors.contactNumber && <div className="errorMsg">{errors.contactNumber}</div>}
                  </div>
                </div>
              </div>

              <div className="mb-3">
                <div className="row">
                  <div className="col-md-4 col-xl-3">
                    <label className="form-label">* {t("vendors.create_vendor.email")}</label>
                  </div>
                  <div className="col-md-7 col-xl-8">
                    <input
                      className="form-control"
                      id="email"
                      type="email"
                      required
                      value={formData.email}
                      onChange={change("email")}
                    />
                    {errors.email && <div className="errorMsg">{errors.email}</div>}
                  </div>
                </div>
              </div>

              <div className="mb-3">
                <div className="row">
                  <div className="col-md-4 col-xl-3">
                    <label className="form-label">* {t("vendors.create_vendor.password")}</label>
                  </div>
                  <div className="col-md-7 col-xl-8">
                    <input
                      className="form-control"
                      id="password"
                      type="password"
                      required
                      value={formData.password}
                      onChange={change("password")}
                    />
                    {errors.password && <div className="errorMsg">{errors.password}</div>}
                  </div>
                </div>
              </div>

              <div className="mb-3">
                <div className="row">
                  <div className="col-md-4 col-xl-3">
                    <label className="form-label">* {t("vendors.create_vendor.confirmPassword")}</label>
                  </div>
                  <div className="col-md-7 col-xl-8">
                    <input
                      className="form-control"
                      id="confirmPassword"
                      type="password"
                      required
                      value={formData.confirmPassword}
                      onChange={change("confirmPassword")}
                    />
                    {errors.confirmPassword && <div className="errorMsg">{errors.confirmPassword}</div>}
                  </div>
                </div>
              </div>
            </form>
          </TabPanel>

          <TabPanel>
            <PermissionFields formData={formData} setFormData={setFormData} />
          </TabPanel>
        </Tabs>

        {/* Form Actions */}
        <div className="text-end">
          <button
            className="btn btn-primary px-5"
            type="button"
            onClick={handleSave}
          >
            {id ? t("vendors.create_vendor.updateVendor") : t("vendors.create_vendor.saveVendor")}
          </button>
        </div>
      </div>
    </Fragment>
  );
};

export default CreateVendors;
