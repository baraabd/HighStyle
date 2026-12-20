import Category = require("../../Model/categoryModel");
import Subcategory = require("../../Model/subCategoryModel");
import { availableQuantity } from "../../Domain/inventory";
import { objectId, refId } from "../../Security/access";
import { readRatings, type Rating } from "../../Services/catalogRatings";

type Owned = { company: unknown };
type Product = Owned & { category?: unknown; subcategory?: unknown };
type RatedProduct = Owned & { id: string; $locals?: { catalogRating?: Rating } };

// GraphQL passes the request context as the third parameter. A public catalog
// page can mix merchants, so never combine IDs across parent companies.
function batchById<Row>(find: (company: string, ids: string[]) => PromiseLike<Row[]>, key: (row: Row) => unknown) {
  type Batch = { ids: Set<string>; result: Promise<Map<string, Row[]>> };
  const requests = new WeakMap<object, Map<string, Batch>>();
  return async (context: object, parent: Owned, value: unknown) => {
    if (value == null || !parent.company) return [];
    const id = String(value);
    const company = objectId(refId(parent.company), "Company");
    const request = context ?? {};
    const batches = requests.get(request) ?? new Map<string, Batch>();
    requests.set(request, batches);
    let batch = batches.get(company);
    if (!batch) {
      const ids = new Set<string>();
      const result = Promise.resolve().then(async () => {
        // Later mutations in this operation must not receive stale values.
        batches.delete(company);
        const groups = new Map<string, Row[]>();
        for (const row of await find(company, [...ids])) {
          const index = String(key(row));
          const group = groups.get(index);
          if (group) group.push(row);
          else groups.set(index, [row]);
        }
        return groups;
      });
      batch = { ids, result };
      batches.set(company, batch);
    }
    batch.ids.add(id);
    return (await batch.result).get(id) ?? [];
  };
}

const categories = batchById((company, ids) => Category.find({ company, _id: { $in: ids } }), row => row._id);
const subcategories = batchById((company, ids) => Subcategory.find({ company, _id: { $in: ids } }), row => row._id);
const children = batchById((company, ids) => Subcategory.find({ company, category_id: { $in: ids } }), row => row.category_id);
const ratings = batchById((_, ids) => readRatings(ids), row => row._id);

async function rating(row: RatedProduct, ctx: object) {
  // Lists preload summaries, while details and mutation payloads can reuse
  // the existing per-request batcher when rating fields are requested.
  return row.$locals?.catalogRating ?? (await ratings(ctx, row, row.id))[0];
}

const productFields = {
  averageRating: async (row: RatedProduct, _: unknown, ctx: object) => (await rating(row, ctx))?.averageRating ?? null,
  reviewCount: async (row: RatedProduct, _: unknown, ctx: object) => (await rating(row, ctx))?.reviewCount ?? 0,
  category: async (row: Product, _: unknown, ctx: object) => (await categories(ctx, row, row.category))[0] ?? null,
  subcategory: async (row: Product, _: unknown, ctx: object) => (await subcategories(ctx, row, row.subcategory))[0] ?? null,
};

export = {
  Category: { subcategories: (row: Owned & { id: string }, _: unknown, ctx: object) => children(ctx, row, row.id) },
  Subcategory: { category: async (row: Owned & { category_id: unknown }, _: unknown, ctx: object) => (await categories(ctx, row, row.category_id))[0] ?? null },
  PhysicalProduct: { ...productFields, availableQuantity },
  DigitalProduct: productFields,
};
