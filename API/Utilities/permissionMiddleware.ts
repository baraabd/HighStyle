import Permission = require("../Model/permissionModel");
import CustomError = require("./CustomError");
import { refId, type Identity } from "../Security/access";

type PermissionKey = { module: string; name: string };
type Resolver<A, C, R> = (parent: unknown, args: A, context: C, info: unknown) => R;

export function checkPermission({ module, name }: PermissionKey) {
  return <A, C extends Identity, R>(resolve: Resolver<A, C, R>) =>
    async (parent: unknown, args: A, context: C, info?: unknown) => {
      if (!context?.user) throw new CustomError("Unauthorized: User not authenticated.", 401);
      const assigned = context.user.permissions;
      if (!assigned?.length) throw new CustomError("Unauthorized: User permissions not found.", 403);
      const ids = assigned.map(refId);
      if (!await Permission.exists({ _id: { $in: ids }, module, name })) {
        throw new CustomError(`Unauthorized: You do not have permission to ${name}.`, 403);
      }
      return resolve(parent, args, context, info);
    };
}
