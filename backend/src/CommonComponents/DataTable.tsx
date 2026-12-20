import { useState } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import { Edit, Trash2 } from "react-feather";
import { toast } from "react-toastify";
import ActionDialog from "@/CommonComponents/ActionDialog";
import Spinner from "@/CommonComponents/Spinner";
import {
  CREATE_CATEGORY, CREATE_SUB_CATEGORY, DELETE_CATEGORY, DELETE_SUB_CATEGORY, UPDATE_CATEGORY, UPDATE_SUB_CATEGORY,
} from "@/GraphQL/Mutations/categoryMutations";
import {
  GET_ALL_CATEGORY, GET_ALL_SUBCATEGORY, type Categories, type Subcategories, type ProductKind, type CategoryRow,
} from "@/GraphQL/Queries/categoryQueries";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import { categorySchema, subCategorySchema, validationErrors } from "@/utils/validation";
import CommonBreadcrumb from "./CommonBreadcrumb";
import CommonCardHeader from "./CommonCardHeader";
import Pagination, { usePagination } from "./Pagination";

type Props = { kind: ProductKind; subcategory?: boolean };
type Editor = { mode: "create" } | { mode: "edit" | "delete"; row: CategoryRow };

export default function DataTable({ kind, subcategory }: Props) {
  const language = useAppSelector(store => store.LangReducer.i18LangStatus);
  const { t } = useTranslation(language);
  const ar = language === "ar";
  const pager = usePagination();
  const [sort, setSort] = useState<"name" | "description">("name");
  const [descending, setDescending] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const categories = useQuery<Categories>(GET_ALL_CATEGORY, { skip: subcategory && editor?.mode !== "create" });
  const children = useQuery<Subcategories>(GET_ALL_SUBCATEGORY, { skip: !subcategory });
  const [create, creating] = useMutation<{ createSubcategory?: { id: string }; createCategory?: { id: string } }>(subcategory ? CREATE_SUB_CATEGORY : CREATE_CATEGORY);
  const [update, updating] = useMutation<{ updateSubcategory?: { id: string }; updateCategory?: { id: string } }>(subcategory ? UPDATE_SUB_CATEGORY : UPDATE_CATEGORY);
  const [remove, removing] = useMutation<{ deleteSubcategory?: boolean; deleteCategory?: boolean }>(subcategory ? DELETE_SUB_CATEGORY : DELETE_CATEGORY);
  const busy = creating.loading || updating.loading || removing.loading;
  const source = subcategory ? children : categories;
  const rows = (subcategory ? children.data?.subcategorieslist : categories.data?.categorieslist) ?? [];
  const visible = rows.filter(row => row.type === kind)
    .sort((a, b) => a[sort].localeCompare(b[sort], language) * (descending ? -1 : 1));
  const start = (pager.page - 1) * pager.limit;
  const add = t(subcategory ? "modalTitle.addSubCategory" : "modalTitle.addCategory");
  const title = t(subcategory ? "subCategory.title" : "category.title");
  const selected = editor && editor.mode !== "create" ? editor.row : undefined;
  const close = () => { setEditor(null); setErrors({}); };

  async function save(form: FormData) {
    if (busy || !editor) return;
    try {
      if (editor.mode === "delete") {
        const { data } = await remove({ variables: subcategory ? { deleteSubcategoryId: editor.row.id } : { deleteCategoryId: editor.row.id } });
        if (!(subcategory ? data?.deleteSubcategory : data?.deleteCategory)) throw new Error(t("toast.error.delete"));
      } else {
        const file = form.get("image");
        const values = {
          name: String(form.get("name") ?? "").trim(), description: String(form.get("description") ?? "").trim(),
          type: String(form.get("type") ?? kind), image: file instanceof File && file.size ? file : undefined,
        };
        if (editor.mode === "create") {
          const category = String(form.get("category") ?? "");
          await (subcategory ? subCategorySchema : categorySchema).validate({ ...values, category }, { abortEarly: false });
          const { data } = await create({ variables: { ...values, ...(subcategory && { categoryId: category }) } });
          if (!(data?.createCategory?.id || data?.createSubcategory?.id)) throw new Error(t("toast.error.update"));
        } else {
          const { data } = await update({ variables: { ...values, [subcategory ? "updateSubcategoryId" : "updateCategoryId"]: editor.row.id } });
          if (!(data?.updateCategory?.id || data?.updateSubcategory?.id)) throw new Error(t("toast.error.update"));
        }
      }
      close();
      if (editor.mode === "delete" && start && visible.length === start + 1) pager.setPage(pager.page - 1);
      await source.refetch();
      toast.success(ar ? "تم حفظ التغييرات" : "Changes saved");
    } catch (error) {
      const fields = validationErrors(error);
      if (fields) setErrors(fields);
      else toast.error(error instanceof Error ? error.message : t("toast.error.update"));
    }
  }

  return <>
    <CommonBreadcrumb title={title} parent={t(kind === "Physical" ? "type.physical" : "type.digital")} />
    <div className="container-fluid"><div className="card">
      <CommonCardHeader title={title} />
      <div className="card-body">
        <button className="btn btn-primary" type="button" onClick={() => setEditor({ mode: "create" })}>{add}</button>
        {source.error ? <p role="alert">{source.error.message}</p> : source.loading ? <Spinner /> :
          <div className="table-responsive">
            <table className="table align-middle mt-3">
              <thead><tr>
                <th>{t("table.image")}</th>
                {(["name", "description"] as const).map(key =>
                  <th key={key} aria-sort={sort !== key ? "none" : descending ? "descending" : "ascending"}>
                    <button className="btn btn-link p-0" type="button" onClick={() => {
                      setDescending(key === sort && !descending); setSort(key); pager.setPage(1);
                    }}>{t("table." + key)}</button>
                  </th>)}
                <th>{t("table.type")}</th><th>{t("table.action")}</th>
              </tr></thead>
              <tbody>{visible.slice(start, start + pager.limit).map(row =>
                <tr key={row.id}>
                  <td>{row.image && <img alt="" width={50} height={50} loading="lazy" src={row.image} />}</td>
                  <td>{row.name}</td><td>{row.description}</td><td>{row.type}</td>
                  <td><button className="btn" aria-label={(ar ? "تعديل " : "Edit ") + row.name} onClick={() => setEditor({ mode: "edit", row })}><Edit size={18} /></button>
                    <button className="btn" aria-label={(ar ? "حذف " : "Delete ") + row.name} onClick={() => setEditor({ mode: "delete", row })}><Trash2 size={18} /></button></td>
                </tr>)}</tbody>
            </table>
            {!visible.length && <p role="status">{t("no_data_found")}</p>}
          </div>}
        <Pagination {...pager} count={visible.length} />
      </div>
    </div></div>
    {editor && <ActionDialog
      title={selected ? selected.name : add}
      confirm={editor.mode === "delete" ? (ar ? "حذف" : "Delete") : selected ? t("category.update") : add}
      cancel={t("category.close")}
      onDismiss={close}
      onConfirm={save}
      destructive={editor.mode === "delete"}
    >
      {editor.mode === "delete" ? (ar ? "تأكيد الحذف؟" : "Confirm deletion?") : <>
        {subcategory && !selected && <div className="mb-3">
          <label className="form-label" htmlFor="category">{t("subCategory.category")}</label>
          <select className="form-select" name="category" id="category" required>
            <option value="">—</option>
            {categories.data?.categorieslist.filter(row => row.type === kind).map(row => <option value={row.id} key={row.id}>{row.name}</option>)}
          </select>
          {categories.error && <p role="alert">{categories.error.message}</p>}
        </div>}
        <div className="mb-3">
          <label className="form-label" htmlFor="name">{t("category.name")}</label>
          <input className="form-control" type="text" name="name" id="name" required minLength={3} defaultValue={selected?.name} />
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="type">{t("category.type")}</label>
          <select className="form-select" id="type" name="type" defaultValue={kind} disabled={subcategory}>
            <option value="Physical">{t("type.physical")}</option>
            <option value="Digital">{t("type.digital")}</option>
          </select>
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="description">{t("category.description")}</label>
          <input className="form-control" type="text" name="description" id="description" required={subcategory} defaultValue={selected?.description} />
        </div>
        <label className="form-label" htmlFor="image">{t("table.image")}</label>
        <input className="form-control" type="file" name="image" id="image" required={!selected} accept="image/jpeg,image/png" />
        {Object.entries(errors).map(([field, message]) => <p role="alert" key={field}>{message}</p>)}
      </>}
    </ActionDialog>}
  </>;
}
