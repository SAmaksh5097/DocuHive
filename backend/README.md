# Folio RAG backend

The backend runs as two processes:

- **FastAPI** handles room lifecycle, uploads, chat, and SSE.
- **ARQ** consumes PDF ingestion jobs from Upstash Redis. Parsing and local embedding work stays out of the request process.

MongoDB Atlas stores room metadata, source PDFs in a GridFS bucket named `source_pdfs`, and room-tagged chunks. The worker downloads source PDFs from GridFS to its own temporary directory, so the API and worker do not need a shared filesystem. Groq provides chat completions, while Cohere's `embed-english-light-v3.0` model creates 384-dimensional document and query embeddings through the LangChain Cohere integration. This avoids downloading model files into Vercel's read-only deployment filesystem.

Rooms created without sign-in are anonymous and expire three hours after creation (`ANONYMOUS_ROOM_TTL_HOURS`, default `3`). Clerk-authenticated rooms are account-owned and do not expire; use `POST /api/rooms/{room_code}/claim` to save a current guest room. Authenticated users can list their saved rooms at `GET /api/rooms/mine`. Room ownership is taken from the verified Clerk session token, never from request data. The API verifies session tokens against the configured Clerk issuer and JWKS URL.

## Configure services

Copy `.env.example` to `.env`, then fill in MongoDB Atlas, Upstash, Groq, Cohere, and the Clerk publishable key. Set `COHERE_API_KEY` and keep the same key in the Vercel backend project's Production environment so both the API and worker can create embeddings. The backend derives the Clerk issuer and JWKS endpoint from its publishable key. Keep `.env` private. `UPSTASH_REDIS_URL` must use the TLS `rediss://` connection URL. Set `CLERK_AUTHORIZED_PARTIES` to the exact browser origin(s) for your frontend. No Clerk secret key is required by this API.

The API can start without credentials so its health endpoint and OpenAPI page remain available, but database, upload, chat, and event operations return a configuration error until their dependency is set up.

## Install and run

From the `backend/` directory:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

In a second terminal, activate the same environment and start the worker:

```powershell
arq app.worker.WorkerSettings
```

The API is available at `http://localhost:8000`; OpenAPI docs are at `/docs` and dependency status is at `/health`. The frontend uses `http://localhost:8000/api` by default.

## Deploy API and ARQ worker to Vercel

Create or keep a Vercel project with the repository root directory set to `backend`. `vercel.json` registers the ARQ Daemon and `Dockerfile` builds its Python worker image. Set `MONGODB_URI`, `MONGODB_DATABASE`, and `UPSTASH_REDIS_URL` in the Vercel project's Production environment; the worker uses these same project variables. Deploy to Production to start the Daemon, then inspect the Daemon logs in Vercel. Daemons run only for Production deployments and require Vercel's Daemons feature to be available for the account.

PDF source files are kept in MongoDB GridFS while queued or processing, then deleted after ingestion. No local upload directory or Vercel Blob token is required. Ensure the Atlas cluster has enough storage for source PDFs and indexed chunks.

### Switching existing chunks to Cohere

After configuring `COHERE_API_KEY`, deploy the updated backend and worker, then run `python scripts/reembed_chunks.py` from the `backend/` directory once. It regenerates every existing chunk vector in MongoDB in batches and records the model name. This is required because vectors created by the previous BGE model cannot be compared meaningfully with Cohere query vectors. The selected Cohere model remains 384-dimensional, so the existing Atlas Vector Search index dimensions do not need to change. Configure the model with `COHERE_EMBEDDING_MODEL`; the older `EMBEDDING_MODEL` variable is ignored.

## Atlas vector index

The application creates standard room and chunk indexes during API startup. Create the Atlas Vector Search index on the `chunks` collection manually. It must be named `vector_index` (or match `VECTOR_INDEX_NAME`) and include both the embedding and tenant filter:

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 384,
      "similarity": "cosine"
    },
    { "type": "filter", "path": "room_code" }
  ]
}
```

Every vector query includes `room_code` as a mandatory `$vectorSearch.filter`. Chunks also store `room_code` and `file_id` for isolation and cleanup.

## API routes

Redis-backed request throttles cover room creation (5/hour), joining (20/minute), room reads (60/minute), claims (10/hour), uploads (10/hour), deletes (30/minute), chat (20/minute per room), and event connections (30/minute per room). Limits key off the signed-in user when present and the client IP otherwise. Without Redis, the API falls back to process-local throttles. A room accepts up to 10 files and 100 MiB total, with at most three queued or processing uploads at once; individual PDFs remain capped at 20 MiB. Upload requests are limited to five concurrent across API processes, PDF ingestion to two concurrent jobs, and questions to four concurrent across the service and two per room. Tune defaults with the `ROOM_MAX_*` and `MAX_CONCURRENT_*` settings. When Redis is unavailable, concurrency limits apply per process.

- `POST /api/rooms` — create a room (maximum 10 rooms)
- `GET /api/rooms/mine` — list the signed-in user's permanent rooms
- `POST /api/rooms/{room_code}/claim` — save an active guest room to the signed-in user's account
- `POST /api/rooms/{room_code}/join` — join without authentication; names are de-duplicated
- `GET /api/rooms/{room_code}` — room metadata, members, and upload statuses
- `GET /api/rooms/{room_code}/events` — Redis-backed SSE room events
- `POST /api/rooms/{room_code}/upload` — validate and enqueue a PDF; returns `202`
- `POST /api/rooms/{room_code}/chat` — retrieve room-only context and answer using the cloud LLM
