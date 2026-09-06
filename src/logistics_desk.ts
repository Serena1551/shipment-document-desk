import express from "express";
import { ZodError } from "zod";
import { ShipmentDocumentDesk } from "./document_answer.js";
import { InfraiClient, InfraiError } from "./infrai_client.js";
import { indexRequestSchema, questionRequestSchema } from "./shipment_records.js";

const app = express();
app.use(express.json({ limit: "1mb" }));
const desk = new ShipmentDocumentDesk(new InfraiClient());

app.post("/shipments/index", async (request, response) => {
  try {
    const input = indexRequestSchema.parse(request.body);
    response.status(201).json(await desk.index(input.records));
  } catch (error) {
    sendError(response, error);
  }
});

app.post("/shipments/answer", async (request, response) => {
  try {
    const input = questionRequestSchema.parse(request.body);
    response.json(await desk.answer(input.shipmentId, input.question, input.topK));
  } catch (error) {
    sendError(response, error);
  }
});

function sendError(response: express.Response, error: unknown): void {
  if (error instanceof ZodError) {
    response.status(400).json({ error: "Invalid request body", issues: error.issues });
    return;
  }
  if (error instanceof InfraiError) {
    response.status(error.status >= 400 && error.status < 500 ? error.status : 502).json({ error: error.message, detail: error.detail });
    return;
  }
  response.status(500).json({ error: error instanceof Error ? error.message : "Unexpected error" });
}

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`Shipment document desk listening on http://localhost:${port}`));
