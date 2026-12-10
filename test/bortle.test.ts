import test from "node:test";
import assert from "node:assert/strict";
import { BORTLE_CLASSES, NATURAL_MCD_M2, bortleFromSqm, bortleLabel, sqmFromArtificial } from "../src/engine/bortle.ts";

test("no artificial light gives the natural 22.00 and class 1", () => {
  assert.ok(Math.abs(sqmFromArtificial(0) - 22.0) < 0.001);
  assert.deepEqual(bortleFromSqm(sqmFromArtificial(0)), { n: 1, orWorse: false });
});

test("ten times the natural sky glow is 2.5 magnitudes worse (known photometry)", () => {
  assert.ok(Math.abs(sqmFromArtificial(NATURAL_MCD_M2 * 9) - 19.5) < 0.001);
});

test("class boundaries follow the printed table", () => {
  const at = (s: number) => bortleFromSqm(s).n;
  assert.equal(at(21.99), 1); assert.equal(at(21.98), 2);
  assert.equal(at(21.89), 2); assert.equal(at(21.88), 3);
  assert.equal(at(21.69), 3); assert.equal(at(21.68), 4);
  assert.equal(at(20.49), 4); assert.equal(at(20.48), 5);
  assert.equal(at(19.5), 5); assert.equal(at(19.49), 6);
  assert.equal(at(18.94), 6); assert.equal(at(18.93), 7);
  assert.equal(at(18.38), 7);
  assert.deepEqual(bortleFromSqm(18.37), { n: 8, orWorse: true });
  assert.equal(bortleLabel(bortleFromSqm(15)), "8 or 9");
  assert.equal(bortleLabel(bortleFromSqm(21)), "4");
});

test("the table has nine classes in order and invents no class 9 sky figure", () => {
  assert.deepEqual(BORTLE_CLASSES.map((c) => c.n), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(BORTLE_CLASSES[8].sqm, null);
});

test("bad input is refused, not turned into a class", () => {
  assert.throws(() => sqmFromArtificial(-1));
  assert.throws(() => sqmFromArtificial(NaN));
  assert.throws(() => bortleFromSqm(NaN));
});
