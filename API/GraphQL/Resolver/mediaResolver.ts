import { upload, resolveImage } from "../../Utilities/upload";
import Media = require("../../Model/mediaModel");
import CustomError = require("../../Utilities/CustomError");
import { deleteImageFromStorage } from "../../Security/storage";
import { companyId, type Identity } from "../../Security/access";
import { checkPermission } from "../../Utilities/permissionMiddleware";
import { companyFor, readPage, type PageArgs } from "../support/collection";

const manage = checkPermission({ module: "Media", name: "Manage Media" });
export = {
  Query: {
    getAllImages: async (_: unknown, args: PageArgs, context: Identity) => {
      const filter = { company: companyId(context) };
      const { rows, ...page } = await readPage(args, Media.find(filter), Media.countDocuments(filter));
      return { images: rows, ...page };
    },
  },
  Mutation: {
    uploadImages: manage(async (_: unknown, { images }: { images?: unknown[] }, context: Identity) => {
      try {
        if (!images?.length) throw new CustomError("No images provided", 400);
        const company = await companyFor(context);
        const uploaded = [];
        for (const value of images) {
          const image = await resolveImage(value);
          if (!("filename" in image) || typeof image.filename !== "string" || !image.filename) {
            throw new CustomError("Invalid filename", 400);
          }
          const filePath = await upload(image, `${company.name.replace(/\s+/g, "")}/Media`);
          const media = await Media.create({ fileName: image.filename, filePath, fileType: image.mimetype, company: company._id })
            .catch(async (error: unknown) => { await deleteImageFromStorage(filePath); throw error; });
          uploaded.push(media);
        }
        return { success: true, images: uploaded };
      } catch {
        return { success: false, images: [] };
      }
    }),
    deleteImage: manage(async (_: unknown, { imageIds }: { imageIds: string[] }, context: Identity) => {
      const filter = { company: companyId(context), _id: { $in: imageIds } };
      const images = await Media.find(filter).select("filePath").lean();
      if (images.length !== imageIds.length) throw new CustomError("Resource not found", 404);
      for (const image of images) if (image.filePath) await deleteImageFromStorage(image.filePath);
      return (await Media.deleteMany(filter)).deletedCount === images.length;
    }),
  },
};
