"use strict";
const CustomError = require("../Utilities/CustomError");
const { upload } = require("../Utilities/upload");
const { deleteImageFromStorage } = require("../Utilities/miscellaneousUtils");

// Files cannot join a MongoDB transaction. Stage new files first; keep old files
// intact until the version-checked database save succeeds. Cleanup failures must
// not turn a committed product write into a misleading mutation failure.
async function stageProductImages(existing, files, removed, directory, io = { upload, remove: deleteImageFromStorage }) {
  existing = existing || []; files = files || []; removed = removed || [];
  if (![existing, files, removed].every(Array.isArray) || removed.some(value => !existing.includes(value))) throw new CustomError("Invalid product image selection", 400);
  const retained = existing.filter(value => !removed.includes(value));
  if (retained.length + files.length > 5) throw new CustomError("You can only have up to 5 images per product", 400);
  const added = [];
  async function cleanup(paths) {
    const results = await Promise.allSettled([...new Set(paths)].map(value => io.remove(value)));
    if (results.some(result => result.status === "rejected")) console.error("Product image cleanup pending; storage reconciliation is required");
  }
  try { for (const file of files) added.push(await io.upload(file, directory)); }
  catch (error) { await cleanup(added); throw error; }
  return { images: [...retained, ...added], rollback: () => cleanup(added), committed: () => cleanup(removed) };
}
module.exports = { stageProductImages };
