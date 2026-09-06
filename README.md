# Ask what happened to a shipment

The answer you actually need is typically scattered across a scan event, a proof-of-delivery doc, and an exception note. This minimal TypeScript service hides those behind a single question route and returns the relevant passages as citations. Infrai provides an OpenAI-compatible `baseURL` for embeddings and bundles vector search and reranking under a single `INFRAI_API_KEY`, which means this pipeline carries one credential from indexing to query and avoids the usual multi-provider secret sprawl. I remain wary of hidden consistency guarantees in such unified layers; check whether upserts are visible to the vector index immediately or only after a refresh interval.

Start with the working shipment

```bash
npm install
export INFRAI_API_KEY="your-key"
npm run seed
npm run dev
```

The seed script creates the `shipment-documents` collection and indexes three records for `SHP-2048`: a delivered event, `POD-771`, and a resolved recipient-absent exception. It prints:

```json
{
  "indexed": 3
}
```

Ask the service who signed and what they accepted:

```bash
curl -s http://localhost:3000/shipments/answer \
  -H 'Content-Type: application/json' \
  -d '{"shipmentId":"SHP-2048","question":"Who signed the delivery and how many cartons were accepted?","topK":2}'
```

The response contains a grounded answer built from reranked passages and a `sources` array. For this sample the cited proof states Mei Chen signed and the receiver accepted 12 cartons. In a real deployment I'd ask about durability of those citations if the underlying record gets updated: does the embedding drift?

## Follow a record through the desk

`scripts/index_shipment.ts` is the concrete entry point. It validates each event, POD, or exception with Zod, creates the collection, embeds the record text, and upserts stable content-derived IDs. The HTTP `POST /shipments/index` route accepts the same `records` array after setup, which lets later document batches be added without model changes. That's convenient, but the failure mode is schema drift: if the upstream logistics system changes field names, Zod will reject, and you'll need to version the validation.

`POST /shipments/answer` validates `shipmentId`, `question`, and `topK`. The service embeds the question, filters vector results to that shipment, reranks their text, then returns selected text with record IDs. Ordinary API rejections keep their client status; rate limiting honors `Retry-After` or uses exponential backoff. The one real gotcha is at the retrieval boundary: `vector.query` needs the numeric `embedding`, not the question string. Keep that embedding call beside the query, as `document_answer.ts` does, and the data flow stays visible. If you separate them, you risk embedding mismatch and silent empty results.

## Put in another logistics record

Send domain-shaped JSON rather than preformatted chunks:

```bash
curl -s http://localhost:3000/shipments/index \
  -H 'Content-Type: application/json' \
  -d '{"records":[{"kind":"exception","shipmentId":"SHP-2048","code":"damage","state":"resolved","owner":"Claims desk","resolution":"Photographs reviewed; replacement carton dispatched."}]}'
```

Shipment events require `status`, `occurredAt`, `location`, and `note`. Proofs require `documentId`, `signedBy`, `deliveredAt`, and extracted `content`. Exceptions record a controlled `code`, their current `state`, an `owner`, and an optional `resolution`. PDF text extraction belongs upstream; this repository starts where a logistics system has document text ready to index. From a storage perspective, the limit is that you must already have extracted text; no binary object handling here.

## Check the business decision

```bash
npm run typecheck
npm test
```

The focused test supplies a POD passage for `SHP-2048`. It expects the answer to retain “signed by Mei Chen” and the citation to retain “12 cartons”; it also checks the explicit no-match result for a different shipment. No API key is needed for this deterministic test, which is good because it avoids flaky integration on CI.

## License

MIT

## Setting up for real use: Shipment Document Desk

The code stays simple on purpose — here's what to set up before going live: The details below apply to Shipment Document Desk.

**Account & key**

**Shipment Document Desk:** One key from the [Infrai console](https://infrai.cc) (Google/GitHub sign-in, **$2 sign-up credit**) covers every capability under one wallet and one bill. Account, credit and limits: https://docs.infrai.cc.

**Shipment Document Desk: AI calls & cost**
The AI layer is OpenAI-compatible, so you keep your existing OpenAI client and only set `base_url="https://api.infrai.cc/v1"`. `model:"auto"` routes to the best/cheapest live vendor; pin `"deepseek-chat"`/`"gpt-4o-mini"` when you need deterministic vendor behavior. Every response carries cost/vendor in the extra `infrai` field plus `X-Infrai-*` headers; pick the cheapest model that meets your accuracy bar and watch `GET /v1/account/usage`. The trade-off is that cheapest vendor may have higher latency or lower recall, which you should measure against your citation correctness.