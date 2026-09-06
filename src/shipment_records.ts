import { z } from "zod";

export const shipmentEventSchema = z.object({
  kind: z.literal("shipment_event"),
  shipmentId: z.string().min(1),
  status: z.enum(["picked_up", "in_transit", "out_for_delivery", "delivered"]),
  occurredAt: z.string().datetime(),
  location: z.string().min(1),
  note: z.string().min(1)
});

export const proofOfDeliverySchema = z.object({
  kind: z.literal("proof_of_delivery"),
  shipmentId: z.string().min(1),
  documentId: z.string().min(1),
  signedBy: z.string().min(1),
  deliveredAt: z.string().datetime(),
  content: z.string().min(1)
});

export const exceptionSchema = z.object({
  kind: z.literal("exception"),
  shipmentId: z.string().min(1),
  code: z.enum(["address_issue", "damage", "recipient_absent", "weather_delay"]),
  state: z.enum(["open", "resolved"]),
  owner: z.string().min(1),
  resolution: z.string().optional()
});

export const shipmentRecordSchema = z.discriminatedUnion("kind", [
  shipmentEventSchema,
  proofOfDeliverySchema,
  exceptionSchema
]);

export const indexRequestSchema = z.object({ records: z.array(shipmentRecordSchema).min(1) });
export const questionRequestSchema = z.object({
  shipmentId: z.string().min(1),
  question: z.string().min(3),
  topK: z.number().int().min(1).max(10).default(4)
});

export type ShipmentRecord = z.infer<typeof shipmentRecordSchema>;

export function recordText(record: ShipmentRecord): string {
  if (record.kind === "shipment_event") {
    return `Shipment ${record.shipmentId} was ${record.status} at ${record.location} on ${record.occurredAt}. ${record.note}`;
  }
  if (record.kind === "proof_of_delivery") {
    return `Proof of delivery ${record.documentId} for shipment ${record.shipmentId}. Signed by ${record.signedBy} at ${record.deliveredAt}. ${record.content}`;
  }
  const resolution = record.resolution ? ` Resolution: ${record.resolution}` : "";
  return `Exception ${record.code} for shipment ${record.shipmentId} is ${record.state}. Owner: ${record.owner}.${resolution}`;
}
