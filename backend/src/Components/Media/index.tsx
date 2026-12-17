import Pagination, { usePagination } from "@/CommonComponents/Pagination";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import { useMutation, useQuery } from "@apollo/client";
import { Fragment, useState } from "react";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Container,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Spinner,
} from "reactstrap";
import { GET_MEDIA_LIST } from "../../GraphQL/Queries/mediaQueries";
import { DELETE_MEDIA, UPLOAD_MEDIA } from "../../GraphQL/Mutations/mediaMutations";
import { toast } from "react-toastify";
import CommonDropzone, { type ImageFields } from "@/CommonComponents/CommonDropzone";
import { Trash2 } from "react-feather";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";


interface Media {
  id: string;
  filePath: string;
  fileName: string;
}

interface GetAllImagesResponse {
  getAllImages: {
    images: Media[];
    totalCount: number;
  };
}

const Media: React.FC = () => {
  const [isDeleteId, setIsDeleteId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [formData, setFormData] = useState<ImageFields>({
    images: [],
    deleteImages: [],
  });


  const pager = usePagination();
  const { data: allMediaData, refetch, loading } = useQuery<GetAllImagesResponse>(GET_MEDIA_LIST, {
    variables: {
      page: pager.page,
      limit: pager.limit,
    },
  });

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  const [uploadMedia, { loading: uploading }] = useMutation<{ uploadImages: { success: boolean } }>(UPLOAD_MEDIA);
  const [deleteMedia, { loading: deleting }] = useMutation<{ deleteImage: boolean }>(DELETE_MEDIA);

  const handleDeleteMedia = async () => {
    try {
      const { data } = await deleteMedia({
        variables: { imageIds: [isDeleteId] },
      });
      if (!data?.deleteImage) throw new Error("Deletion failed");
      toast.success("Deleted Media successfully");
      setModalOpen(false);
      if (pager.page > 1 && allMediaData?.getAllImages.images.length === 1) pager.setPage(pager.page - 1);
      else await refetch();
    } catch (error) {
      console.error("Error deleting Media:", error);
      toast.error("Failed to delete Media");
    }
  };

  const handleSave = async () => {
    try {
      if (formData.images.length > 0) {
        const { data } = await uploadMedia({
          variables: { images: formData.images.filter(image => image instanceof File) },
        });
        if (!data?.uploadImages.success) throw new Error("Upload failed");
        toast.success("Uploaded Media successfully");
        setFormData({ images: [], deleteImages: [] });
        await refetch();
      }
    } catch (error) {
      console.error("Error uploading Media:", error);
      toast.error("Failed to upload Media");
    }
  };

  const toggleModal = () => setModalOpen(!modalOpen);

  return (
    <Fragment>
      <CommonBreadcrumb title={t("media.title")} parent={t("media.title")} />
      <Container fluid>
        <Card>
          <CardHeader>
            <h5>{t("media.dropzone_media")}</h5>
          </CardHeader>
          <CardBody>
            <CommonDropzone formData={formData} setFormData={setFormData} />
            <div className="pull-right">
              <Button onClick={handleSave} disabled={loading || uploading || !formData.images.length}>
                {uploading ? <Spinner size="sm" color="light" /> : t("media.upload")}
              </Button>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <h5>{t("media.media_file_list")}</h5>
          </CardHeader>
          <CardBody>
            <div
              id="batchDelete"
              className="table-responsive category-table media-table coupon-list-delete"
            >
              <table
                className="table mt-5 w-full"
              >
                <thead>
                  <tr>
                    <th className="text-uppercase">{t("media.title")}</th>
                    <th className="text-uppercase">{t("media.file_name")}</th>
                    <th className="text-uppercase">{t("media.action")}</th>
                  </tr>
                </thead>
                <tbody>
                  {allMediaData?.getAllImages?.images?.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="text-center">
                        {t("media.no_data_found")}
                      </td>
                    </tr>
                  ) : (
                    allMediaData?.getAllImages?.images?.map(media => (
                      <tr key={media.id}>
                        <td className="align-middle">
                          <img
                            src={
                              media.filePath !== ""
                                ? media.filePath
                                : "/assets/images/download.png"
                            }
                            alt="no image"
                            style={{ width: "50px", height: "50px" }}
                          />
                        </td>
                        <td className="align-middle">{media.fileName}</td>
                        <td className="align-middle">
                          <Button
                            aria-label={(i18LangStatus === "ar" ? "حذف " : "Delete ") + media.fileName}
                            color="transparent"
                            className="p-1"
                            onClick={() => {
                              setIsDeleteId(media.id);
                              toggleModal();
                            }}
                          >
                            <Trash2 />
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination {...pager} count={allMediaData?.getAllImages.totalCount} />
          </CardBody>
        </Card>
      </Container>
      <Modal
        isOpen={modalOpen}
        toggle={toggleModal}
        className="modal-dialog-centered"
      >
        <ModalHeader toggle={toggleModal}>Confirm Deletion</ModalHeader>
        <ModalBody>Are you sure you want to delete this Media?</ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={toggleModal}>
            Cancel
          </Button>
          <Button color="primary" disabled={deleting || !isDeleteId} onClick={handleDeleteMedia}>
            Delete
          </Button>
        </ModalFooter>
      </Modal>
    </Fragment>
  );
};

export default Media;
