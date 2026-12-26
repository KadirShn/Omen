import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildOffers, CREDIT_PACKS, redeemErrorMessage, storeErrorMessage } from "./creditPacks.ts";

const product = (id, price) => ({ id, price, currency: "TRY", displayPrice: `₺${price}` });

test("the app and the Worker give the same amount for each pack", () => {
  const worker = readFileSync(new URL("../cloudflare-worker/src/purchases.ts", import.meta.url), "utf8");
  const amounts = [...worker.matchAll(/\["(omen_credits_\d+)", (\d+)\]/g)].map(([, id, credits]) => [id, Number(credits)]);
  assert.deepEqual(CREDIT_PACKS.map(({ id, credits }) => [id, credits]), amounts);
});

test("offers keep Google Play's price and are ordered by size", () => {
  const offers = buildOffers([product("omen_credits_40", 199.99), product("other", 1), product("omen_credits_5", 39.99)]);
  assert.deepEqual(offers.map(({ id, displayPrice }) => [id, displayPrice]), [
    ["omen_credits_5", "₺39.99"], ["omen_credits_40", "₺199.99"],
  ]);
  assert.match(offers[1].unitPrice, /5,00/);
});

test("no products means no offers, and a missing price is not invented", () => {
  assert.deepEqual(buildOffers([]), []);
  assert.equal(buildOffers([{ ...product("omen_credits_5", null) }])[0].unitPrice, null);
  assert.equal(buildOffers([{ ...product("omen_credits_5", 1), currency: "x" }])[0].unitPrice, null);
});

test("cancelling is silent, every other failure is explained", () => {
  assert.equal(storeErrorMessage("user-cancelled"), null);
  assert.ok(storeErrorMessage("network-error"));
  assert.ok(storeErrorMessage(undefined));
  assert.match(redeemErrorMessage("NETWORK_ERROR"), /Ödemen alındı/);
});
