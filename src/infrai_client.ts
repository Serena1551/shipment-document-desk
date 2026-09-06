import OpenAI from "openai";

type InfraiErrorBody = { code?: string; message?: string; [key: string]: unknown };
type Envelope<T> = { ok: boolean; data?: T; error?: InfraiErrorBody; metadata?: unknown };

export class InfraiError extends Error {
  public readonly status: number;
  public readonly detail: InfraiErrorBody;

  constructor(status: number, detail: InfraiErrorBody) {
    super(detail.message ?? detail.code ?? "Infrai request rejected");
    this.status = status;
    this.detail = detail;
  }
}

export type SearchHit = { id: string; score: number; metadata?: Record<string, unknown> };

const sleep = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export class InfraiClient {
  private readonly apiKey: string;
  private readonly embeddings: OpenAI;

  constructor(apiKey = process.env.INFRAI_API_KEY) {
    if (!apiKey) throw new Error("Set INFRAI_API_KEY before starting the service");
    this.apiKey = apiKey;
    this.embeddings = new OpenAI({ apiKey, baseURL: "https://api.infrai.cc/v1" });
  }

  async embed(input: string[]): Promise<number[][]> {
    const result = await this.embeddings.embeddings.create({ model: "text-embedding-3-small", input });
    return result.data.map((item) => item.embedding);
  }

  async createCollection(collection: string, dimension: number): Promise<void> {
    await this.post("/v1/vector/collection/create", {
      collection,
      dimension,
      metric: "cosine",
      metadata: { purpose: "shipment-document-qa" }
    }, `collection:${collection}`);
  }

  async upsert(collection: string, vectors: Array<{ id: string; values: number[]; metadata: Record<string, unknown> }>): Promise<void> {
    await this.post("/v1/vector/upsert", { collection, vectors }, `upsert:${collection}:${vectors.map((v) => v.id).join(",")}`);
  }

  async query(collection: string, embedding: number[], shipmentId: string, topK: number): Promise<SearchHit[]> {
    const data = await this.post<{ matches?: SearchHit[]; vectors?: SearchHit[] }>("/v1/vector/query", {
      collection,
      embedding,
      top_k: topK,
      filter: { shipmentId },
      include_metadata: true
    });
    return data.matches ?? data.vectors ?? [];
  }

  async rerank(query: string, candidates: string[], topK: number): Promise<unknown> {
    return this.post("/v1/ai/rerank", { query, candidates, top_k: topK, model: "auto", vendor: "auto" });
  }

  private async post<T>(path: string, body: Record<string, unknown>, idempotencyKey?: string): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await fetch(`https://api.infrai.cc${path}`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {})
        },
        body: JSON.stringify(body)
      });
      const envelope = await response.json() as Envelope<T>;
      if (!envelope.ok) {
        if (response.status === 429 && attempt < 3) {
          const retryAfter = Number(response.headers.get("Retry-After"));
          await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 250 * 2 ** attempt);
          continue;
        }
        throw new InfraiError(response.status, envelope.error ?? { message: "Request rejected" });
      }
      if (response.status >= 500) throw new Error(`Infrai transport error (${response.status})`);
      return envelope.data as T;
    }
    throw new Error("Retry budget exhausted");
  }
}
