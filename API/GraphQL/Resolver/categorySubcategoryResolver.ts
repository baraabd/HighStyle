import { upload } from "../../Utilities/upload";
import Category = require("../../Model/categoryModel");
import Subcategory = require("../../Model/subCategoryModel");
import CustomError = require("../../Utilities/CustomError");
import { deleteImageFromStorage, moveImageInStorage } from "../../Security/storage";
import { companyId, type Identity } from "../../Security/access";
import { checkPermission } from "../../Utilities/permissionMiddleware";
import { companyFor, readPage, type ById, type Paged } from "../support/collection";

type CategoryFields = { name?: string; type?: "Physical" | "Digital"; description?: string; image?: unknown };
type CategoryPatch = CategoryFields & ById;
type Folder = "categories" | "subcategories";
const add = checkPermission({ module: "Category", name: "Add Category" });
const edit = checkPermission({ module: "Category", name: "Edit Category" });
const remove = checkPermission({ module: "Category", name: "Delete Category" });

async function categoryValues(context: Identity, folder: Folder, { name, description, type, image }: CategoryFields,
                              previous?: { image?: string | null; type: string }) {
  const company = await companyFor(context);
  const target = `${company.name.replace(/\s+/g, "")}/${folder}/${type || previous?.type}`;
  const previousImage = previous?.image;
  let path: string | undefined;
  if (image) path = await upload(image, target);
  else if (previousImage && type && type !== previous.type) {
    path = await moveImageInStorage(previousImage, `${target}/${previousImage.split("/").pop()}`);
  }
  return {
    ...(name && { name }), ...(description != null && { description }),
    ...(type && { type }), ...(path && { image: path }), company: company._id,
  };
}

type Existing = { image?: string | null; type: string };
async function updateCategory(folder: Folder, args: CategoryPatch, context: Identity) {
  const filter = { _id: args.id, company: companyId(context) };
  const parent = folder === "categories";
  const old: Existing | null = await (parent ? Category.findOne(filter) : Subcategory.findOne(filter));
  if (!old) throw new CustomError("Category not found", 404);
  const updates = await categoryValues(context, folder, args, old);
  const updated = await (parent
    ? Category.findOneAndUpdate(filter, updates, { returnDocument: "after", runValidators: true })
    : Subcategory.findOneAndUpdate(filter, updates, { returnDocument: "after", runValidators: true }));
  if (!updated) throw new CustomError("Category not found", 404);
  if (args.image && old.image) await deleteImageFromStorage(old.image);
  return updated;
}

function deleteCategory(folder: Folder) {
  return remove(async (_: unknown, { id }: ById, context: Identity) => {
    const filter = { _id: id, company: companyId(context) };
    const deleted = await (folder === "categories" ? Category.findOneAndDelete(filter) : Subcategory.findOneAndDelete(filter));
    if (!deleted) throw new CustomError("Category not found", 404);
    if (deleted.image) await deleteImageFromStorage(deleted.image);
    return true;
  });
}

export = {
  Query: {
    categories: async (_: unknown, { pagination }: Paged) => {
      const { rows, totalCount, ...page } = await readPage(pagination, Category.find(), Category.countDocuments());
      return { categories: rows, total: totalCount, ...page };
    },
    subcategories: async (_: unknown, { pagination }: Paged) => {
      const { rows, totalCount, ...page } = await readPage(pagination, Subcategory.find(), Subcategory.countDocuments());
      return { subcategories: rows, total: totalCount, ...page };
    },
    categorieslist: (_: unknown, _args: unknown, context: Identity) => Category.find({ company: companyId(context) }),
    subcategorieslist: (_: unknown, _args: unknown, context: Identity) => Subcategory.find({ company: companyId(context) }),
    category: (_: unknown, { id }: ById) => Category.findById(id),
    subcategory: (_: unknown, { id }: ById) => Subcategory.findById(id),
  },
  Mutation: {
    createCategory: add(async (_: unknown, args: CategoryFields, context: Identity) =>
      Category.create(await categoryValues(context, "categories", args))),
    createSubcategory: add(async (_: unknown, args: CategoryFields & { categoryId: string }, context: Identity) => {
      if (!args.name || !args.categoryId) throw new CustomError("Name and Category ID are required", 400);
      return Subcategory.create({ description: "", ...await categoryValues(context, "subcategories", args), category_id: args.categoryId });
    }),
    updateCategory: edit((_: unknown, args: CategoryPatch, context: Identity) => updateCategory("categories", args, context)),
    updateSubcategory: edit((_: unknown, args: CategoryPatch, context: Identity) => updateCategory("subcategories", args, context)),
    deleteCategory: deleteCategory("categories"),
    deleteSubcategory: deleteCategory("subcategories"),
  },
};
