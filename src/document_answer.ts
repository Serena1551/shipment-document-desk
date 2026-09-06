import { createHash } from "node:crypto";
import type { ShipmentRecord } from "./shipment_records.js";
import { recordText } from "./shipment_records.js";
import { InfraiClient } from "./infrai_client.js";

const COLLECTION = "shipment-documents";

export type AnswerSource = { recordId: string; text: string };
export type DocumentAnswer = { shipmentId: string; answer: string; sources: AnswerSource[] };

export function composeAnswer(shipmentId: string, sources: AnswerSource[]): DocumentAnswer {
  const answer = sources.length === 0
    ? `No indexed document passage was found for shipment ${shipmentId}.`
    : sources.map((source) => source.text).join(" ");
  return { shipmentId, answer, sources };
}

function recordId(record: ShipmentRecord, text: string): string {
  return `${record.shipmentId}-${createHash("sha256").update(text).digest("hex").slice(0, 16)}`;
}

export class ShipmentDocumentDesk {
  private readonly infrai: InfraiClient;

  constructor(infrai: InfraiClient) {
    this.infrai = infrai;
  }

  async index(records: ShipmentRecord[]): Promise<{ indexed: number }> {
    const texts = records.map(recordText);
    const embeddings = await this.infrai.embed(texts);
    await this.infrai.upsert(COLLECTION, records.map((record, index) => ({
      id: recordId(record, texts[index]),
      values: embeddings[index],
      metadata: { shipmentId: record.shipmentId, kind: record.kind, text: texts[index] }
    })));
    return { indexed: records.length };
  }

  async answer(shipmentId: string, question: string, topK: number): Promise<DocumentAnswer> {
    const [embedding] = await this.infrai.embed([question]);
    const hits = await this.infrai.query(COLLECTION, embedding, shipmentId, topK * 2);
    const candidates = hits.flatMap((hit) => typeof hit.metadata?.text === "string" ? [hit.metadata.text] : []);
    if (candidates.length === 0) return composeAnswer(shipmentId, []);

    const reranked = await this.infrai.rerank(question, candidates, topK);
    const ordered = extractRerankedTexts(reranked, candidates).slice(0, topK);
    const sources = ordered.map((text, index) => ({ recordId: hits[index]?.id ?? `result-${index + 1}`, text }));
    return composeAnswer(shipmentId, sources);
  }
}

function extractRerankedTexts(value: unknown, fallback: string[]): string[] {
  const container = value as { results?: Array<{ text?: string; candidate?: string; index?: number }> };
  if (!Array.isArray(container?.results)) return fallback;
  return container.results.flatMap((item) => {
    if (typeof item.text === "string") return [item.text];
    if (typeof item.candidate === "string") return [item.candidate];
    if (typeof item.index === "number" && fallback[item.index]) return [fallback[item.index]];
    return [];
  });
}
