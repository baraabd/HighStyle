import { useQuery } from "@apollo/client/react";
import {
  GET_ALL_CATEGORY, GET_ALL_SUBCATEGORY, type ProductKind, type Categories, type Subcategories,
} from "@/GraphQL/Queries/categoryQueries";

export function useCategoryOptions(kind: ProductKind, categoryId: string) {
  const parent = useQuery<Categories>(GET_ALL_CATEGORY);
  const children = useQuery<Subcategories>(GET_ALL_SUBCATEGORY, { skip: !categoryId });
  const options = (rows?: Categories["categorieslist"]) => rows
    ?.filter(item => item.type === kind)
    .map(item => <option key={item.id} value={item.id}>{item.name}</option>);
  return {
    categories: options(parent.data?.categorieslist),
    subcategories: options(children.data?.subcategorieslist.filter(item => item.category.id === categoryId)),
  };
}
