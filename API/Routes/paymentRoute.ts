import express = require("express");
import { handleWebhook } from "../Controller/paymentController";

const router = express.Router();
// Register before express.json() to verify the exact bytes signed by Stripe.
router.post("/webhook", express.raw({ type: "application/json", limit: "1mb" }), (req, res, next) => {
  handleWebhook(req, res).catch(next);
});
export = router;
