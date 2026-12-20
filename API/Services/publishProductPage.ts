import PhysicalProduct = require("../Model/physicalProductModel");
import CustomError = require("../Utilities/CustomError");
import { companyId, objectId, type Identity } from "../Security/access";
import { cleanCopy, orderedPhotos, validEdit, type PageEdit } from "../shared/productPage.js";

export type Publication = { id: string; input: PageEdit };

export async function publishProductPage({ id, input }: Publication, context: Identity) {
  const product = await PhysicalProduct.findOne({
    _id: objectId(id), company: companyId(context), bgProductId: { $exists: false },
  });
  if (!product) throw new CustomError("Product not found", 404);
  const conflict = () => new CustomError("Product changed. Reload the page before publishing.", 409);
  if ((product.__v ?? 0) !== input.revision) throw conflict();
  const photos = product.images ?? [];
  if (!validEdit(input, photos.length)) throw new CustomError("Invalid page content or discount", 400);

  // The client can select an existing photo, never supply a replacement URL.
  // Leave price, availability, ownership, reservations and supplier fields alone.
  product.set("pageCopy", cleanCopy(input));
  product.discount = input.discount;
  if (input.cover) product.images = orderedPhotos(photos, input.cover);
  try {
    // optimisticConcurrency also covers changes between the read and this write.
    return await product.save();
  } catch (error) {
    if (error instanceof Error && error.name === "VersionError") throw conflict();
    if (error instanceof Error && error.name === "ValidationError") {
      throw new CustomError("Product cannot be published with these settings", 400);
    }
    throw error;
  }
}
