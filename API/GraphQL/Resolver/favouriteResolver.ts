import Favourite = require("../../Model/favouriteModel");
import CustomError = require("../../Utilities/CustomError");

type FavouriteArgs = { userId: string; productId: string; productType: "PhysicalProduct" | "DigitalProduct" };
const product = { path: "productId", select: "_id title price colors sizes images status" };

export = {
  Query: {
    getFavourites: (_: unknown, { userId }: { userId: string }) => Favourite.find({ userId }).populate(product),
  },
  Mutation: {
    addToFavourite: async (_: unknown, { userId, productId, productType }: FavouriteArgs) => {
      const selection = { userId, productId, productType };
      if (await Favourite.exists(selection)) throw new CustomError("Product already in favourites", 409);
      const item = await Favourite.create(selection);
      return item.populate(product);
    },
    removeFromFavourite: async (_: unknown, { userId, productId, productType }: FavouriteArgs) => {
      if (!await Favourite.findOneAndDelete({ userId, productId, productType })) throw new CustomError("Favourite not found", 404);
      return "Favourite removed successfully";
    },
  },
};
