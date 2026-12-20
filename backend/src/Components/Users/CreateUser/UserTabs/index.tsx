import PermissionFields from "@/CommonComponents/PermissionFields";
import React, { Fragment, useEffect, useState } from "react";
import { Tab, TabList, TabPanel, Tabs } from "react-tabs";
import AccountDetails from "./AccountDetails";
import { useMutation, useQuery } from "@apollo/client/react";
import { USER_BY_ID } from "../../../../GraphQL/Queries/userQueries";
import { CREATE_USER, UPDATE_USER } from "../../../../GraphQL/Mutations/userMutations";
import { toast } from "react-toastify";
import { useSearchParams } from "next/navigation";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

export type Errors = {
  firstName?: string;
  lastName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

export type UserFields = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirmPassword: string;
  allowedPermissions: string[];
}

const UserTabs: React.FC = () => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);
  const [activeTab, setActiveTab] = useState<number>(0);
  const [errors, setErrors] = useState<Errors>({});
  const [formData, setFormData] = useState<UserFields>({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    confirmPassword: "",
    allowedPermissions: []
  });

  const searchParams = useSearchParams();
  const id = searchParams.get("id");

  const { data: userByID } = useQuery<{ userById: { firstname: string; lastname: string; email: string; permissions: string[] } }>(USER_BY_ID, {
    variables: { userId: id },
    skip: !id,
  });

  useEffect(() => {
    if (userByID) {
      setFormData({
        firstName: userByID.userById.firstname,
        lastName: userByID.userById.lastname,
        email: userByID.userById.email,
        password: "",
        confirmPassword: "",
        allowedPermissions: userByID.userById.permissions
      });
    } else {
      setFormData({
        firstName: "",
        lastName: "",
        email: "",
        password: "",
        confirmPassword: "",
        allowedPermissions: []
      })
    }
  }, [userByID]);

  const [createUser] = useMutation<{ createUser: { id: string } | null }>(CREATE_USER);
  const [updateUser] = useMutation<{ updateUser: { id: string } | null }>(UPDATE_USER);

  const handleNext = () => {
    if (validateForm()) setActiveTab(1);
  };

  const handleSave = async () => {
    if (!validateForm()) { setActiveTab(0); return; }
    const input = {
      email: formData.email, firstname: formData.firstName, lastname: formData.lastName,
      permissions: formData.allowedPermissions, ...(formData.password && { password: formData.password }),
    };
    try {
      if (id) {
        const { data } = await updateUser({ variables: { userId: id, input } });
        if (!data?.updateUser?.id) throw new Error("Save failed");
        toast.success(t("toast.success.userUpdated"));
      } else {
        const { data } = await createUser({ variables: { input } });
        if (!data?.createUser?.id) throw new Error("Save failed");
        setFormData({ firstName: "", lastName: "", email: "", password: "", confirmPassword: "", allowedPermissions: [] });
        setActiveTab(0);
        toast.success(t("toast.success.userCreated"));
      }
    } catch {
      toast.error(t("toast.error.userCreateError"));
    }
  };

  const validateForm = (): boolean => {
    const newErrors: Errors = {};
    let isValid = true;

    if (!formData.firstName) {
      newErrors.firstName = t("validateForm.firstNameRequired");
      isValid = false;
    }

    if (!formData.lastName) {
      newErrors.lastName = t("validateForm.lastNameRequired");
      isValid = false;
    }

    if (!formData.email) {
      newErrors.email = t("validateForm.emailRequired");
      isValid = false;
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = t("validateForm.emailInvalid");
      isValid = false;
    }

    if (!id && !formData.password) {
      newErrors.password = t("validateForm.passwordRequired");
      isValid = false;
    }

    if ((!id || formData.password) && !formData.confirmPassword) {
      newErrors.confirmPassword = t("validateForm.confirmPasswordRequired");
      isValid = false;
    } else if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = t("validateForm.passwordMismatch");
      isValid = false;
    }

    setErrors(newErrors);
    return isValid;
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    handleNext();
  };

  return (
    <Fragment>
      <Tabs selectedIndex={activeTab} onSelect={(index) => setActiveTab(index)}>
        <TabList className="nav nav-tabs tab-coupon">
          <Tab className="nav-link">{t("user.create_user.accountTab")}</Tab>
          <Tab className="nav-link">{t("user.create_user.permissionTab")}</Tab>
        </TabList>

        <TabPanel>
          <AccountDetails
            setFormData={setFormData}
            formData={formData}
            handleSubmit={handleSubmit}
            errors={errors}
          />
        </TabPanel>

        <TabPanel>
          <PermissionFields formData={formData} setFormData={setFormData} />
        </TabPanel>
      </Tabs>

      <div className="pull-right">
        {activeTab < 1 ? (
          <button className="btn btn-primary" type="button" onClick={handleNext}>
            {t("user.create_user.permission.next")}
          </button>
        ) : (
          <button className="btn btn-primary" type="button" onClick={handleSave}>
            {t("user.create_user.permission.save")}
          </button>
        )}
      </div>
    </Fragment>
  );
};

export default UserTabs;
