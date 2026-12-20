import assert from "node:assert/strict";
import test from "node:test";
import { readSelection, saveSelection } from "../helpers/Compare/selection.ts";

test("comparison migrates only unique product identifiers, never cached prices or stock", () => {
  const id = "a".repeat(24);
  let serialized = JSON.stringify([{ id, price: -1 }, null, id, { id: "/" }, 7]);
  const storage = {
    getItem: () => serialized,
    setItem(name: string, value: string) {
      assert.equal(name, "jämföra");
      serialized = value;
    },
  };
  assert.deepEqual(readSelection(storage), [id]);
  saveSelection(storage, [id, id]);
  assert.equal(serialized, JSON.stringify([id]));
  assert.throws(() => saveSelection(storage, ["invalid"]), TypeError);
});

test("corrupt or unavailable comparison storage produces an empty selection", () => {
  for (const value of [null, "{", "{}", "null", "[false,[],{}]"]) {
    assert.deepEqual(readSelection({ getItem: () => value }), []);
  }
  assert.deepEqual(readSelection({ getItem: () => { throw new Error("blocked"); } }), []);
});
