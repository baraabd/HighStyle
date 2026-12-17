import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import PermissionFields from "@/CommonComponents/PermissionFields";
import { useMutation, useQuery } from "@apollo/client";
import { Fragment, useEffect, useState } from "react";
import { Tab, TabList, TabPanel, Tabs } from "react-tabs";
import { Button, Col, Container, Form, FormGroup, Input, Label, Row } from "reactstrap";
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
      <Container fluid>
        <Tabs selectedIndex={activeTab} onSelect={(index) => setActiveTab(index)}>
          <TabList className="nav nav-tabs tab-coupon">
            <Tab className="nav-link">{t("vendors.create_vendor.account")}</Tab>
            <Tab className="nav-link">{t("vendors.create_vendor.permission")}</Tab>
          </TabList>

          <TabPanel>
            <Form className="needs-validation user-add">
              <h4>{t("vendors.create_vendor.accountDetails")}</h4>
              <FormGroup>
                <Row>
                  <Col xl="3" md="4">
                    <Label>* {t("vendors.create_vendor.name")}</Label>
                  </Col>
                  <Col xl="8" md="7">
                    <Input
                      id="name"
                      type="text"
                      required
                      value={formData.name}
                      onChange={change("name")}
                    />
                    {errors.name && <div className="errorMsg">{errors.name}</div>}
                  </Col>
                </Row>
              </FormGroup>

              <FormGroup>
                <Row>
                  <Col xl="3" md="4">
                    <Label>* {t("vendors.create_vendor.businessType")}</Label>
                  </Col>
                  <Col xl="8" md="7">
                    <Input
                      id="businessType"
                      type="select"
                      name="businessType"
                      value={formData.businessType}
                      onChange={change("businessType")}
                    >
                      <option value="" disabled>
                        {t("vendors.create_vendor.selectType")}
                      </option>
                      <option value="Physical">{t("vendors.create_vendor.physical")}</option>
                      <option value="Digital">{t("vendors.create_vendor.digital")}</option>
                    </Input>
                    {errors.businessType && <div className="errorMsg">{errors.businessType}</div>}
                  </Col>
                </Row>
              </FormGroup>

              <FormGroup>
                <Row>
                  <Col xl="3" md="4">
                    <Label>* {t("vendors.create_vendor.address")}</Label>
                  </Col>
                  <Col xl="8" md="7">
                    <Input
                      id="address"
                      type="text"
                      required
                      value={formData.address}
                      onChange={change("address")}
                    />
                    {errors.address && <div className="errorMsg">{errors.address}</div>}
                  </Col>
                </Row>
              </FormGroup>

              <FormGroup>
                <Row>
                  <Col xl="3" md="4">
                    <Label>* {t("vendors.create_vendor.contactNumber")}</Label>
                  </Col>
                  <Col xl="8" md="7">
                    <Input
                      id="contactNumber"
                      type="text"
                      required
                      value={formData.contactNumber}
                      onChange={change("contactNumber")}
                      max="10"
                    />
                    {errors.contactNumber && <div className="errorMsg">{errors.contactNumber}</div>}
                  </Col>
                </Row>
              </FormGroup>

              <FormGroup>
                <Row>
                  <Col xl="3" md="4">
                    <Label>* {t("vendors.create_vendor.email")}</Label>
                  </Col>
                  <Col xl="8" md="7">
                    <Input
                      id="email"
                      type="email"
                      required
                      value={formData.email}
                      onChange={change("email")}
                    />
                    {errors.email && <div className="errorMsg">{errors.email}</div>}
                  </Col>
                </Row>
              </FormGroup>

              <FormGroup>
                <Row>
                  <Col xl="3" md="4">
                    <Label>* {t("vendors.create_vendor.password")}</Label>
                  </Col>
                  <Col xl="8" md="7">
                    <Input
                      id="password"
                      type="password"
                      required
                      value={formData.password}
                      onChange={change("password")}
                    />
                    {errors.password && <div className="errorMsg">{errors.password}</div>}
                  </Col>
                </Row>
              </FormGroup>

              <FormGroup>
                <Row>
                  <Col xl="3" md="4">
                    <Label>* {t("vendors.create_vendor.confirmPassword")}</Label>
                  </Col>
                  <Col xl="8" md="7">
                    <Input
                      id="confirmPassword"
                      type="password"
                      required
                      value={formData.confirmPassword}
                      onChange={change("confirmPassword")}
                    />
                    {errors.confirmPassword && <div className="errorMsg">{errors.confirmPassword}</div>}
                  </Col>
                </Row>
              </FormGroup>
            </Form>
          </TabPanel>

          <TabPanel>
            <PermissionFields formData={formData} setFormData={setFormData} />
          </TabPanel>
        </Tabs>

        {/* Form Actions */}
        <div className="text-end">
          <Button
            color="primary"
            className="px-5"
            onClick={handleSave}
          >
            {id ? t("vendors.create_vendor.updateVendor") : t("vendors.create_vendor.saveVendor")}
          </Button>
        </div>
      </Container>
    </Fragment>
  );
};

export default CreateVendors;
