# DocuHive

DocuHive is a shared document study room. Upload PDFs, invite others with a room code, and ask questions answered from the room’s indexed documents.


### Home page

<img width="1917" height="967" alt="image" src="https://github.com/user-attachments/assets/7000367d-f780-468d-ac47-5549f4582039" />


### Room and documents


<img width="1917" height="966" alt="image" src="https://github.com/user-attachments/assets/6192d59f-c2b8-467a-8b02-0b826c421992" />



### Document chat

<img width="1917" height="967" alt="image" src="https://github.com/user-attachments/assets/3d3ab947-0027-4fc5-9394-d1fd62f65aca" />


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

The frontend can be deployed from `frontend/` to Vercel. The backend is configured for Vercel with the API and an ARQ worker daemon.

