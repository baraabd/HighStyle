import { useTranslation } from "@/app/i18n/client";
import { COUPON_PRODUCTS } from "@/GraphQL/Queries/productQueries";
import { useAppSelector } from "@/Redux/Hooks";
import { useQuery } from "@apollo/client";
import { useState } from "react";
import type { CouponProps } from "./index";
import Pagination, { usePagination } from "@/CommonComponents/Pagination";
import { Button, Col, Form, FormGroup, Input, Label, Row } from "reactstrap";

type Products = { products: { id: string; title: string }[]; total: number };
type Options = { merchantPhysicalProducts: Products; merchantDigitalProducts: Products };

const RestrictionForm = ({ formData, setFormData, errors }: CouponProps) => {
  const pager = usePagination();
  const [search, setSearch] = useState("");
  const { data, error, loading } = useQuery<Options>(COUPON_PRODUCTS, {
    variables: { pagination: { page: pager.page, limit: pager.limit }, search: search || null },
  });
  const physical = data?.merchantPhysicalProducts;
  const digital = data?.merchantDigitalProducts;
  const products = [...physical?.products ?? [], ...digital?.products ?? []];
  const { i18LangStatus } = useAppSelector(store => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);
  const ar = i18LangStatus === "ar";

  function handleInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const { name, value } = event.currentTarget;
    setFormData(previous => ({ ...previous, [name]: value }));
  }
  function toggle(id: string) {
    setFormData(previous => {
      const selected = previous.restrictionProducts;
      return { ...previous, restrictionProducts: selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id] };
    });
  }

  return (
    <Form className="needs-validation" noValidate onSubmit={event => {
      event.preventDefault();
      pager.setPage(1);
      setSearch(String(new FormData(event.currentTarget).get("search") ?? "").trim());
    }}>
      <h4>{t("coupon.addcoupon.restriction")}</h4>
      <fieldset>
        <legend>{t("coupon.addcoupon.products")}</legend>
        <div className="d-flex gap-2">
          <Input name="search" type="search" aria-label={ar ? "بحث" : "Search"} />
          <Button type="submit">{ar ? "بحث" : "Search"}</Button>
        </div>
        {error && <p role="alert">{error.message}</p>}
        <div className="d-flex flex-wrap gap-3 mt-2" aria-busy={loading}>
          {products.map(product => <Label key={product.id}>
            <Input type="checkbox" checked={formData.restrictionProducts.includes(product.id)} onChange={() => toggle(product.id)} />
            {" "}{product.title}
          </Label>)}
        </div>
        <Pagination {...pager} count={Math.max(physical?.total ?? 0, digital?.total ?? 0)} />
        <p>{t("coupon.addcoupon.selected_products")} · {formData.restrictionProducts.length}</p>
        {formData.restrictionProducts.map(id =>
          <Button type="button" className="me-2 mb-2" key={id} onClick={() => toggle(id)}>
            {products.find(product => product.id === id)?.title ?? id} ×
          </Button>)}
        {errors.restrictionProducts && <p role="alert">{errors.restrictionProducts}</p>}
      </fieldset>
      <FormGroup>
        <Row>
          <Col xl="3" md="4">
            <Label>{t("coupon.addcoupon.minimum_spend")}</Label>
          </Col>
          <Col md="7">
            <Input
              id="minSpend"
              type="number"
              name="minSpend"
              value={formData.minSpend || ""}
              onChange={handleInputChange}
            />
            {errors?.minSpend && <div className="errorMsg">{errors?.minSpend}</div>}
          </Col>
        </Row>
      </FormGroup>

      <FormGroup>
        <Row>
          <Col xl="3" md="4">
            <Label>{t("coupon.addcoupon.maximum_spend")}</Label>
          </Col>
          <Col md="7">
            <Input
              id="maxSpend"
              type="number"
              name="maxSpend"
              value={formData.maxSpend || ""}
              onChange={handleInputChange}
            />
            {errors?.maxSpend && <div className="errorMsg">{errors?.maxSpend}</div>}
          </Col>
        </Row>
      </FormGroup>
    </Form>
  );
};

export default RestrictionForm;
