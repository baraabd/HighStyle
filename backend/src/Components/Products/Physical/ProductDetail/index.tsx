'use client'
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import Spinner from "@/CommonComponents/Spinner";
import ProductDetailSlider from "./ProductDetailSlider";
import ProductInformation from "./ProductInformation";
import { useQuery } from "@apollo/client/react";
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
      <div className="container-fluid">
        <div className="d-flex justify-content-center align-items-center" style={{ height: "100vh" }}>
          <Spinner style={{ width: '3rem', height: '3rem', color: '#ff8084' }} />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container-fluid">
        <div className="d-flex justify-content-center align-items-center" style={{ height: "100vh" }}>
          <h3>Error: {error.message}</h3>
        </div>
      </div>
    );
  }

  const product = physicalProductByID?.physicalProduct;
  if (!product) return <p role="status">Product unavailable</p>;

  return (
    <>
      <CommonBreadcrumb title="Product Detail" parent="Physical" />
      <div className="container-fluid">
        <div className="card">
          <div className="card-body">
            <div className="row product-page-main">
              <ProductDetailSlider title={product.title} data={product.images} />
              <ProductInformation data={product} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default ProductDetail;

