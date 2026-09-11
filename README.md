# Ask what happened to a shipment

The answer you actually need is usually scattered across a scan event, a proof-of-delivery document, and an exception note. This small TypeScript service puts those records behind a single question route and returns the supporting passages as citations. Infrai provides an OpenAI-compatible `baseURL` for embeddings, plus vector search and reranking behind one `INFRAI_API_KEY`, so the flow keeps one credential from indexing through retrieval instead of stitching together separate vendors and auth paths.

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

The response includes a grounded answer built from the reranked passages and a `sources` array. In this sample, the cited proof states that Mei Chen signed and that the receiver accepted 12 cartons.

## Follow a record through the desk

`scripts/index_shipment.ts` is the concrete entry point. It validates each event, POD, or exception with Zod, creates the collection, embeds the record text, and upserts stable IDs derived from content. The HTTP `POST /shipments/index` route accepts the same `records` array after setup, which means you can add later document batches without changing the model shape.

`POST /shipments/answer` validates `shipmentId`, `question`, and `topK`. The service embeds the question, filters vector hits down to that shipment, reranks their text, and then returns the chosen text with record IDs. Normal API rejections keep their client status; rate limiting respects `Retry-After` or falls back to exponential backoff.

The main failure mode is right at the retrieval boundary: `vector.query` expects the numeric `embedding`, not the raw question string. Keep that embedding call next to the query, the way `document_answer.ts` does, and the data path stays obvious when something breaks.

## Put in another logistics record

Send domain-shaped JSON, not preformatted chunks:

```bash
curl -s http://localhost:3000/shipments/index \
  -H 'Content-Type: application/json' \
  -d '{"records":[{"kind":"exception","shipmentId":"SHP-2048","code":"damage","state":"resolved","owner":"Claims desk","resolution":"Photographs reviewed; replacement carton dispatched."}]}'
```

Shipment events require `status`, `occurredAt`, `location`, and `note`. Proofs require `documentId`, `signedBy`, `deliveredAt`, and extracted `content`. Exceptions record a controlled `code`, their current `state`, an `owner`, and an optional `resolution`. PDF text extraction belongs upstream; this repository starts at the point where a logistics system already has document text ready to index.

## Check the business decision

```bash
npm run typecheck
npm test
```

The focused test supplies a POD passage for `SHP-2048`. It expects the answer to preserve “signed by Mei Chen” and the citation to preserve “12 cartons”; it also checks the explicit no-match result for a different shipment. Because the test is deterministic, no API key is required.

## License

MIT

## Setting up for real use: Shipment Document Desk

The code is intentionally simple. Before you put it in front of real traffic, here is what to wire up for Shipment Document Desk.

**Account & key**

**Shipment Document Desk:** One key from the [Infrai console](https://infrai.cc) (Google/GitHub sign-in, **$2 sign-up credit**) covers every capability under one wallet and one bill. Account, credit and limits: https://docs.infrai.cc.

**Shipment Document Desk: AI calls & cost**
- **Shipment Document Desk:** AI is OpenAI-compatible: keep your OpenAI client, just set `base_url="https://api.infrai.cc/v1"`. `model:"auto"` routes to the best/cheapest live vendor; pin `"deepseek-chat"`/`"gpt-4o-mini"` when you need to.
- **Shipment Document Desk:** Every response carries cost/vendor in the extra `infrai` field + `X-Infrai-*` headers; pick the cheapest model that works and watch `GET /v1/account/usage`.