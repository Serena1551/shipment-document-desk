import { describe, expect, it } from "vitest";
import { composeAnswer } from "../src/document_answer.js";

describe("shipment document answer", () => {
  it("keeps the proof-of-delivery statement and citation together", () => {
    const result = composeAnswer("SHP-2048", [{
      recordId: "pod-771",
      text: "Proof of delivery POD-771 was signed by Mei Chen for 12 cartons."
    }]);
    expect(result.answer).toContain("signed by Mei Chen");
    expect(result.sources).toEqual([{ recordId: "pod-771", text: expect.stringContaining("12 cartons") }]);
  });

  it("states when the shipment filter has no matching passage", () => {
    expect(composeAnswer("SHP-9999", []).answer).toBe("No indexed document passage was found for shipment SHP-9999.");
  });
});
