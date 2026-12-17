import { useTranslation } from "@/app/i18n/client";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import Pagination, { usePagination } from "@/CommonComponents/Pagination";
import { DELETE_USER } from "@/GraphQL/Mutations/userMutations";
import { USER_LIST, type Staff } from "@/GraphQL/Queries/userQueries";
import { useAppSelector } from "@/Redux/Hooks";
import { useMutation, useQuery } from "@apollo/client";
import Link from "next/link";
import { Fragment, useState } from "react";
import { toast } from "react-toastify";
import { Button, Card, CardBody, CardHeader, Container, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";

const UserList = () => {

  const [modalOpen, setModalOpen] = useState(false);
  const [isDeleteId, setIsDeleteId] = useState<string | null>(null);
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
    try {
      const { data } = await deleteUser({
        variables: { userId: isDeleteId },
      });
      if (!data?.deleteUser.success) throw new Error("Deletion failed");
      toast.success(t("toast.success.userDeleted"));
      setModalOpen(false);
      await refetch();
    } catch (error) {
      console.error("Error deleting User:", error);
      toast.error(t("toast.success.userDeleteError"));
    }
  }

  const toggleModal = () => setModalOpen(!modalOpen);
  const lang = i18LangStatus;

  return (
    <Fragment>
      <CommonBreadcrumb title={t("user.userlist.title")} parent={t("user.userlist.users")} />
      <Container fluid>
        <Card>
          <CardHeader>
            <h5>{t("user.userlist.title")}</h5>
          </CardHeader>
          <CardBody>
            <div className="btn-popup pull-right">
              <Link href={`/${lang}/users/create-user`}>
                <Button color="secondary">
                  {t("user.userlist.create_user")}
                </Button>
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
                            <span style={{ cursor: "pointer" }} onClick={() => {
                              setIsDeleteId(user.id);
                              toggleModal();
                            }}>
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
          </CardBody>
        </Card>
      </Container>
      <Modal isOpen={modalOpen} toggle={toggleModal} className="modal-dialog-centered">
        <ModalHeader toggle={toggleModal}>{t("user.userlist.confirm_deletion")}</ModalHeader>
        <ModalBody>
          {t("user.userlist.confirm_message")}
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={toggleModal}> {t("user.userlist.cancel")}</Button>
          <Button color="primary" onClick={handleDeleteUser}> {t("user.userlist.delete")}</Button>
        </ModalFooter>
      </Modal>
    </Fragment>
  );
};

export default UserList;
