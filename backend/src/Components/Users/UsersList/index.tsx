import { useTranslation } from "@/app/i18n/client";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import Pagination, { usePagination } from "@/CommonComponents/Pagination";
import { DELETE_USER } from "@/GraphQL/Mutations/userMutations";
import { USER_LIST, type Staff } from "@/GraphQL/Queries/userQueries";
import { useAppSelector } from "@/Redux/Hooks";
import { useMutation, useQuery } from "@apollo/client/react";
import Link from "next/link";
import { Fragment, useState } from "react";
import { toast } from "react-toastify";
import ActionDialog from "@/CommonComponents/ActionDialog";
import Spinner from "@/CommonComponents/Spinner";

const UserList = () => {

  const [deleteId, setDeleteId] = useState<string | null>(null);
  const pager = usePagination();

  const { data, loading, error, refetch } = useQuery<{ users: { users: Pick<Staff, "id" | "image" | "firstname" | "lastname" | "email">[]; totalCount: number } }>(USER_LIST, { variables: { page: pager.page, limit: pager.limit } });
  const [deleteUser] = useMutation<{ deleteUser: { success: boolean } }>(DELETE_USER)

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  if (loading) return <div className="d-flex justify-content-center py-5">
    <Spinner style={{ color: '#ff8084' }} />
  </div>;
  if (error) return <p>{t("user.userlist.fetchError")}</p>;

  const handleDeleteUser = async () => {
    if (!deleteId) return;
    try {
      const { data } = await deleteUser({
        variables: { userId: deleteId },
      });
      if (!data?.deleteUser.success) throw new Error("Deletion failed");
      toast.success(t("toast.success.userDeleted"));
      setDeleteId(null);
      await refetch();
    } catch (error) {
      console.error("Error deleting User:", error);
      toast.error(t("toast.success.userDeleteError"));
    }
  }

  const lang = i18LangStatus;

  return (
    <Fragment>
      <CommonBreadcrumb title={t("user.userlist.title")} parent={t("user.userlist.users")} />
      <div className="container-fluid">
        <div className="card">
          <div className="card-header">
            <h5>{t("user.userlist.title")}</h5>
          </div>
          <div className="card-body">
            <div className="btn-popup pull-right">
              <Link href={`/${lang}/users/create-user`}>
                <button className="btn btn-secondary" type="submit">
                  {t("user.userlist.create_user")}
                </button>
              </Link>
            </div>
            <div className="clearfix"></div>
            <div id="batchDelete" className="category-table user-list order-table coupon-list-delete">
              <table className="table mt-5 w-full" style={{ minWidth: '1200px' }}>
                <thead>
                  <tr>
                    <th className="text-uppercase">{t("user.userlist.profile_image")}</th>
                    <th className="text-uppercase">{t("user.userlist.first_name")}</th>
                    <th className="text-uppercase">{t("user.userlist.last_name")}</th>
                    <th className="text-uppercase">{t("user.userlist.email")}</th>
                    <th className="text-uppercase">{t("user.userlist.action")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.users.users.length ? (
                    data.users.users.map((user) => (
                      <tr key={user.id}>
                        <td>
                          <img
                            src={user.image || '/assets/images/download.png'}
                            alt="Profile"
                            style={{ width: '50px', height: '50px' }}
                          />
                        </td>
                        <td className="align-middle">{user.firstname}</td>
                        <td className="align-middle">{user.lastname}</td>
                        <td className="align-middle">{user.email}</td>
                        <td className="align-middle">
                          <div style={{ display: "flex", justifyContent: "start", gap: "10px" }}>
                            <Link href={`/${lang}/users/create-user?id=${user.id}`}>
                              <span style={{ cursor: "pointer" }}>
                                <i className="fa fa-pencil" style={{ color: "rgb(40, 167, 69)", fontSize: "18px" }} />
                              </span>
                            </Link>
                            <span style={{ cursor: "pointer" }} onClick={() => setDeleteId(user.id)}>
                              <i className="fa fa-trash" style={{ color: "#e4566e", fontSize: "18px" }} />
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="text-center">
                        {t("user.userlist.no_users_found")}
                      </td>
                    </tr>
                  )}
                </tbody>

              </table>
            </div>
            <Pagination
              count={data?.users.totalCount}
              {...pager}
            />
          </div>
        </div>
      </div>
      {deleteId && <ActionDialog
        title={t("user.userlist.confirm_deletion")}
        confirm={t("user.userlist.delete")}
        cancel={t("user.userlist.cancel")}
        onDismiss={() => setDeleteId(null)}
        onConfirm={handleDeleteUser}
        destructive
      >
        {t("user.userlist.confirm_message")}
      </ActionDialog>}
    </Fragment>
  );
};

export default UserList;
