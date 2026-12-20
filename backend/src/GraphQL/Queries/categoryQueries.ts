import { gql } from "@apollo/client";

export type ProductKind = "Physical" | "Digital";
export type CategoryRow = { id: string; name: string; image: string | null; description: string; type: ProductKind };
export type Categories = { categorieslist: CategoryRow[] };
export type Subcategories = { subcategorieslist: (CategoryRow & { category: { id: string } })[] };

export const GET_ALL_CATEGORY = gql`
  query Categorieslist {
    categorieslist { id name type image description }
  }
`;

export const GET_ALL_SUBCATEGORY = gql`
  query Subcategorieslist {
    subcategorieslist { id name type image description category { id } }
  }
`;
