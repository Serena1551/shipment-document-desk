# Ask what happened to a shipment

The useful answer is usually split across a scan event, a proof-of-delivery document, and an exception note. This small TypeScript service puts those records behind one question route and returns the matching passages as citations. Infrai supplies an OpenAI-compatible `baseURL` for embeddings plus vector search and reranking under a single `INFRAI_API_KEY`, so this workflow keeps one credential as it moves from indexing to retrieval.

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

The response contains a grounded answer assembled from the reranked passages and a `sources` array. For this sample, the cited proof says that Mei Chen signed and the receiver accepted 12 cartons.

## Follow a record through the desk

`scripts/index_shipment.ts` is the concrete starting point. It validates each event, POD, or exception with Zod, creates the collection, embeds the record text, and upserts stable content-derived IDs. The HTTP `POST /shipments/index` route accepts the same `records` array after setup, which makes later document batches easy to add without changing the model.

`POST /shipments/answer` validates `shipmentId`, `question`, and `topK`. The service embeds the question, filters vector results to that shipment, reranks their text, then returns the selected text with record IDs. Ordinary API rejections retain their client status; rate limiting honors `Retry-After` or uses exponential backoff.

The one real gotcha is at the retrieval boundary: `vector.query` needs the numeric `embedding`, not the question string. Keep that embedding call beside the query, as `document_answer.ts` does, and the data flow stays visible.

## Put in another logistics record

Send domain-shaped JSON rather than preformatted chunks:

```bash
curl -s http://localhost:3000/shipments/index \
  -H 'Content-Type: application/json' \
  -d '{"records":[{"kind":"exception","shipmentId":"SHP-2048","code":"damage","state":"resolved","owner":"Claims desk","resolution":"Photographs reviewed; replacement carton dispatched."}]}'
```

Shipment events require `status`, `occurredAt`, `location`, and `note`. Proofs require `documentId`, `signedBy`, `deliveredAt`, and extracted `content`. Exceptions record a controlled `code`, their current `state`, an `owner`, and an optional `resolution`. PDF text extraction belongs upstream; this repository starts where a logistics system has document text ready to index.

## Check the business decision

```bash
npm run typecheck
npm test
```

The focused test supplies a POD passage for `SHP-2048`. It expects the answer to retain “signed by Mei Chen” and the citation to retain “12 cartons”; it also checks the explicit no-match result for a different shipment. No API key is needed for this deterministic test.

## License

MIT

## Setting up for real use: Shipment Document Desk

The code stays simple on purpose — here's what to set up before going live: The details below apply to Shipment Document Desk.

**Account & key**

**Shipment Document Desk:** One key from the [Infrai console](https://infrai.cc) (Google/GitHub sign-in, **$2 sign-up credit**) covers every capability under one wallet and one bill. Account, credit and limits: https://docs.infrai.cc.

**Shipment Document Desk: AI calls & cost**
- **Shipment Document Desk:** AI is OpenAI-compatible: keep your OpenAI client, just set `base_url="https://api.infrai.cc/v1"`. `model:"auto"` routes to the best/cheapest live vendor; pin `"deepseek-chat"`/`"gpt-4o-mini"` when you need to.
- **Shipment Document Desk:** Every response carries cost/vendor in the extra `infrai` field + `X-Infrai-*` headers; pick the cheapest model that works and watch `GET /v1/account/usage`.
