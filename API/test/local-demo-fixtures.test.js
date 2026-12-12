"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseEnv } = require("node:util");
const { makeFixtures, IMAGE_IDS, validateLocalEnv, withPlatformAdmin, generatePassword } = require("../scripts/local-demo-fixtures");
const env = {NODE_ENV:"development",APP_ENV:"development",PAYMENTS_ENABLED:"false",STRIPE_MODE:"test",LIVE_PAYMENTS_APPROVED:"false",MONGODB_ATLAS:"mongodb://127.0.0.1:27018/highstyle_dev?replicaSet=rs0",JWT_SECRET:"a".repeat(64)};
test("50 distinct fixtures with 10 subcategories and 38 verified existing photo names",()=>{
  const list=makeFixtures();assert.equal(list.length,50);assert.equal(new Set(list.map(p=>p.SKU)).size,50);assert.equal(new Set(list.map(p=>p.title)).size,50);assert.equal(new Set(list.map(p=>p.category)).size,2);assert.equal(new Set(list.map(p=>p.category+"/"+p.subcategory)).size,10);assert.equal(new Set(list.map(p=>p.sourceFile)).size,38);
  for(const p of list){assert.ok(IMAGE_IDS.includes(Number.parseInt(p.sourceFile)));assert.ok(p.price>0&&p.stockQuantity>0);assert.equal(p.status,"Available");assert.equal(p.reservedQuantity,0);assert.ok(p.tags.includes("maison-local-demo"));assert.match(p.description,/not a real offer/);}
});
test("local demo guard accepts only the two documented loopback replica-set ports",()=>{
  assert.equal(validateLocalEnv(env),env.MONGODB_ATLAS);assert.match(validateLocalEnv({...env,MONGODB_ATLAS:env.MONGODB_ATLAS.replace("27018","27017")}),/27017/);
  for(const changed of [{NODE_ENV:"production"},{APP_ENV:"staging"},{PAYMENTS_ENABLED:"true"},{STRIPE_MODE:"live"},{LIVE_PAYMENTS_APPROVED:"true"},{MONGODB_ATLAS:"mongodb://example.com:27018/highstyle_dev?replicaSet=rs0"},{MONGODB_ATLAS:env.MONGODB_ATLAS.replace("highstyle_dev","production")},{JWT_SECRET:"short"}])assert.throws(()=>validateLocalEnv({...env,...changed}));
});
test("allowlist is idempotent and preserves existing local config and other admins",()=>{
  const first="1".repeat(24),second="2".repeat(24);const before="JWT_SECRET=private-test-value\r\nPLATFORM_ADMIN_IDS="+first+"\r\nPAYMENTS_ENABLED=false\r\n";const after=withPlatformAdmin(before,second);assert.equal(withPlatformAdmin(after,second),after);assert.equal(parseEnv(after).PLATFORM_ADMIN_IDS,first+","+second);assert.equal(parseEnv(after).JWT_SECRET,"private-test-value");assert.equal(parseEnv(after).PAYMENTS_ENABLED,"false");assert.equal(parseEnv(withPlatformAdmin("PAYMENTS_ENABLED=false\n",second)).PLATFORM_ADMIN_IDS,second);
});
test("malformed and duplicate allowlists are rejected",()=>{
  assert.throws(()=>withPlatformAdmin("PLATFORM_ADMIN_IDS=invalid\n","2".repeat(24)));assert.throws(()=>withPlatformAdmin("PLATFORM_ADMIN_IDS=\nPLATFORM_ADMIN_IDS=\n","2".repeat(24)));assert.throws(()=>withPlatformAdmin("","bad"));
});
test("passwords are generated individually and fit existing bcrypt limits",()=>{
  const a=generatePassword(),b=generatePassword();assert.notEqual(a,b);assert.ok(a.length>=14&&Buffer.byteLength(a,"utf8")<=72);assert.match(a,/[A-Z]/);assert.match(a,/[a-z]/);assert.match(a,/\d/);
});
