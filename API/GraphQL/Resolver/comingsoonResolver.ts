import ComingSoon = require("../../Model/comingsoonModel");
import CustomError = require("../../Utilities/CustomError");

export = {
  Query: { getAllEmails: () => ComingSoon.find().sort({ createdAt: -1 }) },
  Mutation: {
    notifyMe: async (_: unknown, { email }: { email: string }) => {
      try {
        const result = await ComingSoon.updateOne({ email }, { $setOnInsert: { email } }, { upsert: true, runValidators: true });
        return result.upsertedCount
          ? `Thank you! We will notify you at ${email} when we launch.`
          : "This email is already registered.";
      } catch {
        throw new CustomError("Failed to save your email. Please try again later.", 500);
      }
    },
  },
};
