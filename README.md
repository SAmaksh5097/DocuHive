# DocuHive

DocuHive is a shared document study room. Upload PDFs, invite others with a room code, and ask questions answered from the room’s indexed documents.

## Screenshots

Add screenshots in `docs/screenshots/`, then replace the placeholders below with the matching image paths.

### Home page

<!-- Add screenshot here, for example: ![DocuHive home page](docs/screenshots/home.png) -->


### Room and documents

<!-- Add screenshot here, for example: ![DocuHive room](docs/screenshots/room.png) -->


### Document chat

<!-- Add screenshot here, for example: ![Chat using room documents](docs/screenshots/chat.png) -->

## Features

- Create a room or join one with a room code.
- Upload PDF documents and track their indexing status.
- Ask questions grounded in documents indexed for that room.
- Use guest rooms or sign in with Clerk to save rooms to an account.
- Share live room updates with server-sent events.
- Use light and dark themes.

## Project structure

```text
frontend/   React + Vite web app
backend/    FastAPI API and ARQ PDF ingestion worker
```

## Run locally

### Frontend

```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```

Set the frontend environment values in `frontend/.env` for your local backend and Clerk setup.

### Backend API

In another terminal:

```powershell
cd backend
Copy-Item .env.example .env
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Fill in the required service settings in `backend/.env`. Keep this file private and do not commit credentials.

### PDF worker

In a third terminal, from `backend/` with the virtual environment activated:

```powershell
arq app.worker.WorkerSettings
```

The API and worker use MongoDB Atlas for room and document data, Upstash Redis for queues and live events, Cohere for embeddings, and Groq for chat completions.

## Deployment

The frontend can be deployed from `frontend/` to Vercel. The backend is configured for Vercel with the API and an ARQ worker daemon. See [backend deployment notes](backend/README.md) for service setup and deployment details.

## License

Add a license before redistributing this project.
