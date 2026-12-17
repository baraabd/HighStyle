import Review = require("../../Model/reviewModel");
import CustomError = require("../../Utilities/CustomError");

type ByProduct = { productId: string };
type ReviewKey = ByProduct & { userId: string };
type Fields = { rating: number; comment: string };
export = {
  Query: {
    getReviews: (_: unknown, { productId }: ByProduct) =>
      Review.find({ productId }).sort({ createdAt: -1 }).populate("userId", "firstname lastname"),
  },
  Mutation: {
    writeReview: async (_: unknown, { productId, userId, rating, comment }: ReviewKey & Fields) => {
      if (await Review.exists({ productId, userId })) throw new CustomError("You have already reviewed this product.", 409);
      await Review.create({ productId, userId, rating, comment });
      return { message: "Review added successfully" };
    },
    updateReview: async (_: unknown, { productId, userId, rating, comment }: ReviewKey & Partial<Fields>) => {
      const changes = { ...(rating != null && { rating }), ...(comment != null && { comment }) };
      const updated = await Review.findOneAndUpdate({ productId, userId }, changes, { runValidators: true });
      if (!updated) throw new CustomError("Review not found for this product by the user.", 404);
      return { message: "Review updated successfully" };
    },
  },
};
