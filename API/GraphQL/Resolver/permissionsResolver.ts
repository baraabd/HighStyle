import Permission = require("../../Model/permissionModel");

export = { Query: { permissions: () => Permission.find().select("id name description module") } };
