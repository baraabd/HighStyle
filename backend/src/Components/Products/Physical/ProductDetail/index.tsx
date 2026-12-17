'use client'

import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import { Card, CardBody, Container, Row, Spinner } from "reactstrap";
import ProductDetailSlider from "./ProductDetailSlider";
import ProductInformation from "./ProductInformation";
import { useQuery } from "@apollo/client";
import { PHYSICAL_PRODUCT_BY_ID, type PhysicalProduct } from "@/GraphQL/Queries/productQueries";
import { useSearchParams } from "next/navigation";

const ProductDetail = () => {
  const searchParams = useSearchParams()
  const id = searchParams.get('id');

  const { data: physicalProductByID, loading, error } = useQuery<{ physicalProduct: PhysicalProduct | null }>(PHYSICAL_PRODUCT_BY_ID, {
    skip: !id,
    variables: {
      physicalProductId: id,
    }
  });

  if (loading) {
    return (
      <Container fluid>
        <div className="d-flex justify-content-center align-items-center" style={{ height: "100vh" }}>
          <Spinner style={{ width: '3rem', height: '3rem', color: '#ff8084' }} />
        </div>
      </Container>
    );
  }

  if (error) {
    return (
      <Container fluid>
        <div className="d-flex justify-content-center align-items-center" style={{ height: "100vh" }}>
          <h3>Error: {error.message}</h3>
        </div>
      </Container>
    );
  }

  const product = physicalProductByID?.physicalProduct;
  if (!product) return <p role="status">Product unavailable</p>;

  return (
    <>
      <CommonBreadcrumb title="Product Detail" parent="Physical" />
      <Container fluid>
        <Card>
          <CardBody>
            <Row className="product-page-main">
              <ProductDetailSlider title={product.title} data={product.images} />
              <ProductInformation data={product} />
            </Row>
          </CardBody>
        </Card>
      </Container>
    </>
  );
};

export default ProductDetail;

