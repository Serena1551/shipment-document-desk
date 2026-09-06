import { ShipmentDocumentDesk } from "../src/document_answer.js";
import { InfraiClient } from "../src/infrai_client.js";
import { shipmentRecordSchema } from "../src/shipment_records.js";

const records = [
  { kind: "shipment_event", shipmentId: "SHP-2048", status: "delivered", occurredAt: "2026-08-28T10:14:00.000Z", location: "Suzhou dock 3", note: "Cartons arrived with seals intact." },
  { kind: "proof_of_delivery", shipmentId: "SHP-2048", documentId: "POD-771", signedBy: "Mei Chen", deliveredAt: "2026-08-28T10:14:00.000Z", content: "Receiver counted 12 cartons and accepted the delivery." },
  { kind: "exception", shipmentId: "SHP-2048", code: "recipient_absent", state: "resolved", owner: "East China dispatch", resolution: "Driver returned during the receiver's staffed window." }
].map((record) => shipmentRecordSchema.parse(record));

const infrai = new InfraiClient();
await infrai.createCollection("shipment-documents", 1536);
const result = await new ShipmentDocumentDesk(infrai).index(records);
console.log(JSON.stringify(result, null, 2));
