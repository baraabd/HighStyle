import CustomError = require("../Utilities/CustomError");
import { upload } from "../Utilities/upload";
import { deleteImageFromStorage } from "../Security/storage";

// Files cannot join a MongoDB transaction. Stage new files first; keep old files
// intact until the version-checked database save succeeds. Cleanup failures must
// not turn a committed product write into a misleading mutation failure.
type Storage = { upload: typeof upload; remove: (path: string) => Promise<unknown> };

async function stageProductImages(original: string[] | null | undefined, uploads: readonly unknown[] | null | undefined,
  deleted: string[] | null | undefined, directory: string, io: Storage = { upload, remove: deleteImageFromStorage }) {
  const existing = original ?? [], files = uploads ?? [], removed = deleted ?? [];
  if (![existing, files, removed].every(Array.isArray) || removed.some(value => !existing.includes(value))) throw new CustomError("Invalid product image selection", 400);
  const retained = existing.filter(value => !removed.includes(value));
  if (retained.length + files.length > 5) throw new CustomError("You can only have up to 5 images per product", 400);
  const added: string[] = [];
  async function cleanup(paths: string[]) {
    const results = await Promise.allSettled([...new Set(paths)].map(value => io.remove(value)));
    if (results.some(result => result.status === "rejected")) console.error("Product image cleanup pending; storage reconciliation is required");
  }
  try { for (const file of files) added.push(await io.upload(file, directory)); }
  catch (error) { await cleanup(added); throw error; }
  return { images: [...retained, ...added], rollback: () => cleanup(added), committed: () => cleanup(removed) };
}
export { stageProductImages };
