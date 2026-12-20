import Company = require("../../Model/companyModel");
import CustomError = require("../../Utilities/CustomError");
import { companyId, type Identity, pagination } from "../../Security/access";

export type PageArgs = { page?: number | null; limit?: number | null };
export type Paged = { pagination?: PageArgs | null };
export type ById = { id: string };

type WindowQuery<Row> = { skip(offset: number): { limit(count: number): PromiseLike<Row[]> } };

// Count the same filter once. These GraphQL reads run outside database transactions.
export async function readPage<Row>(args: PageArgs | null | undefined, find: WindowQuery<Row>, count: PromiseLike<number>) {
  const { page, limit, skip } = pagination(args?.page ?? 1, args?.limit ?? 10);
  const [rows, totalCount] = await Promise.all([find.skip(skip).limit(limit), count]);
  return { rows, totalCount, totalPages: Math.ceil(totalCount / limit), currentPage: page };
}

export async function companyFor(context: Identity) {
  const company = await Company.findById(companyId(context)).select("name");
  if (!company) throw new CustomError("Company not found", 404);
  return company;
}
