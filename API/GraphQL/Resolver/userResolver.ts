import bcrypt = require("bcryptjs");
import User = require("../../Model/userModel");
import CustomError = require("../../Utilities/CustomError");
import { deleteImageFromStorage } from "../../Security/storage";
import { checkPermission } from "../../Utilities/permissionMiddleware";
import { cookieOptions } from "../../Security/http";
import { issueSession, logoutCookies, type SessionWriter } from "../../Security/session";
import { companyId, type Identity } from "../../Security/access";
import { companyFor, readPage, type PageArgs } from "../support/collection";
import { accountImage, accountPermissions } from "../support/accounts";

type Profile = { email: string; firstname: string; lastname: string };
type UserInput = Profile & { password: string; permissions: string[] };
type Login = { email: string; password: string; rememberMe: boolean };
type Logout = Identity & { res: { clearCookie(name: string, options: ReturnType<typeof cookieOptions>): unknown } };
type UserKey = { userId: string };
const permitted = (action: string) => checkPermission({ module: "Users", name: `${action} Users` });
const fields = "email firstname lastname company image role permissions";

async function profile(context: Identity) {
  const user = await User.findById(context.userId).select(fields).populate("permissions", "module name description");
  if (!user) throw new CustomError("Not authenticated", 401);
  return user;
}

export = {
  Query: {
    me: (_: unknown, _args: unknown, ctx: Identity) => profile(ctx),
    userlist: (_: unknown, _args: unknown, ctx: Identity) => User.find({ role: "User", company: companyId(ctx) }).select(fields),
    users: async (_: unknown, args: PageArgs, ctx: Identity) => {
      const filter = { role: "User", company: companyId(ctx) } as const;
      const { rows, ...page } = await readPage(args, User.find(filter).select(fields), User.countDocuments(filter));
      return { users: rows, ...page };
    },
    userById: (_: unknown, { userId }: UserKey, ctx: Identity) => User.findOne({ _id: userId, company: companyId(ctx) }).select(fields),
  },
  Mutation: {
    register: async () => { throw new CustomError("Public administrator registration is disabled", 403); },
    login: async (_: unknown, { email, password, rememberMe }: Login, ctx: SessionWriter) => {
      const user = await User.findOne({ email }).populate("permissions").populate("company");
      if (!user || !await bcrypt.compare(password, user.password)) throw new CustomError("Invalid credentials", 401);
      const token = issueSession(ctx, "staff", user, rememberMe);
      return { user, token };
    },
    logout: (_: unknown, _args: unknown, ctx: Logout) => {
      for (const name of logoutCookies(ctx)) ctx.res.clearCookie(name, cookieOptions());
      return true;
    },
    createUser: permitted("Add")(async (_: unknown, { input, image }: { input: UserInput; image?: unknown }, ctx: Identity) => {
      const { email, firstname, lastname, password } = input;
      const company = await companyFor(ctx);
      if (await User.exists({ email })) throw new CustomError("User already exists with this email", 400);
      const permissions = await accountPermissions(input.permissions, "User");
      const user = await User.create({
        email, firstname, lastname, role: "User", permissions, company: company._id,
        password: await bcrypt.hash(password, 10), image: image ? await accountImage(image, company.name, "users") : null,
      });
      return user;
    }),
    updateUser: permitted("Edit")(async (_: unknown, { userId, input, image }: UserKey & { input?: Partial<UserInput>; image?: unknown }, ctx: Identity) => {
      const company = await companyFor(ctx);
      const user = await User.findOne({ _id: userId, company: company._id });
      if (!user) throw new CustomError("User not found", 404);
      if (input?.email && input.email !== user.email) {
        if (await User.exists({ email: input.email })) throw new CustomError("Another user already exists with this email", 400);
        user.email = input.email;
      }
      if (input?.firstname) user.firstname = input.firstname;
      if (input?.lastname) user.lastname = input.lastname;
      if (input?.permissions) user.set("permissions", await accountPermissions(input.permissions, "User"));
      if (input?.password) {
        user.password = await bcrypt.hash(input.password, 10);
        user.authVersion = (user.authVersion ?? 0) + 1;
      }
      if (image) user.image = await accountImage(image, company.name, "users");
      return user.save();
    }),
    deleteUser: permitted("Delete")(async (_: unknown, { userId }: UserKey, ctx: Identity) => {
      const user = await User.findOneAndDelete({ _id: userId, company: companyId(ctx), role: "User" });
      if (!user) throw new CustomError("User not found", 404);
      if (user.image) await deleteImageFromStorage(user.image);
      return { success: true, message: `User with ID ${userId} has been deleted successfully.` };
    }),
    updateMe: async (_: unknown, { input }: { input: Partial<Profile> & { company?: string } }, ctx: Identity) => {
      const user = await profile(ctx);
      if (input.company && String(input.company) !== String(user.company)) throw new CustomError("Company membership cannot be changed", 403);
      if (input.email) user.email = input.email;
      if (input.firstname) user.firstname = input.firstname;
      if (input.lastname) user.lastname = input.lastname;
      return user.save();
    },
  },
};
