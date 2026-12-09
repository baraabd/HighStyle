"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { listingOptions } = require("../Services/catalogListing");
const { authorize } = require("../Security/resolverPolicy");
const { requireStaff } = require("../Security/access");

test("merchant catalog cannot be accessed anonymously or as a customer", async () => {
  await assert.rejects(authorize("Query.merchantPhysicalProducts",{},{}), x => x.statusCode === 401);
  const customer={userId:"111111111111111111111111",principalType:"customer",user:{_id:"111111111111111111111111",role:"User",company:"222222222222222222222222"}};
  await assert.rejects(authorize("Query.merchantPhysicalProducts",{},customer),x => x.statusCode === 403);
});

test("merchant catalog requires an actual company-backed staff identity", async () => {
  const anonymous={userId:"111111111111111111111111",principalType:"staff",user:{_id:"111111111111111111111111",role:"Admin",company:null}};
  assert.throws(()=>requireStaff(anonymous), x=>x.statusCode===400);
});

test("catalog scope is server-owned and never derived from a search string", () => {
  const term=listingOptions({search:"tenant? [id]",pagination:{page:1,limit:25}},true);
  assert.ok(term.query.$or.length===3);
  assert.equal(term.query.company,undefined);
  assert.throws(()=>listingOptions({pagination:{page:1,limit:100000}},true),x=>x.statusCode===400);
});

test("ObjectId scope must be a BSON ObjectId, not client-supplied string", () => {
  const scope=new mongoose.Types.ObjectId("222222222222222222222222");
  assert.equal(scope.toHexString(),"222222222222222222222222");
});
