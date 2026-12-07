import type { Db } from "mongodb";

// One-off for development databases created before decimal quantities (O2).
// Idempotent: rows already stored as Decimal128 do not match the filter, so a second run changes nothing.
export async function convertProductQuantities(db: Db): Promise<number> {
  const result = await db
    .collection("products")
    .updateMany({ quantity: { $type: "number" } }, [
      { $set: { quantity: { $toDecimal: "$quantity" } } },
    ]);
  return result.modifiedCount;
}
