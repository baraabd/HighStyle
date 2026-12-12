import React from "react";
import { imageSource } from "../../storefront/commerce.mjs";
// Supplied gallery content is not a connected Instagram feed.
export default function Gallery({ images = [] }) {
  if (images.length === 0) return null;
  return <section className="hs-container" aria-label="HighStyle gallery"><div className="hs-product-grid">{images.map((image, index) => <img key={index} src={imageSource(image.src)} alt={image.alt || ""} loading="lazy" />)}</div></section>;
}
