import { sandboxSettings } from "./access";
import { initializeControl } from "./control";
import { ensureFulfillmentIndexes } from "./fulfillmentLedger";
import { ensureSlackIndexes, slackWebhook } from "./slack";
import { cjDatabase, ensureTaskIndexes } from "./tasks";
import Product = require("../Model/physicalProductModel");
import Company = require("../Model/companyModel");
import Shipment = require("../Model/shipmentModel");

export async function prepareCj() {
  const settings = sandboxSettings();
  const db = cjDatabase();
  if (db.databaseName !== "highstyle_dev" || (await db.admin().command({ hello: 1 })).setName !== "rs0" ||
      !await Company.exists({ _id: settings.companyId })) throw new Error("Missing CJ local replica set or company");
  slackWebhook(process.env.SLACK_WEBHOOK_URL);
  await Promise.all([Product.init(), Shipment.init(), ensureTaskIndexes(), ensureSlackIndexes(),
    ensureFulfillmentIndexes(), initializeControl(settings.companyId)]);
  return settings;
}
