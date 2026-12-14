# Mistral chatbot with document Q&A (RAG)

A chat interface for Mistral models that can answer questions about your own documents. You upload a PDF or text file, the backend splits it into overlapping chunks, embeds them with `mistral-embed` and stores them in a FAISS index; at each question the closest chunks are retrieved and passed to the model as context.

## Features

- Chat with several Mistral models (`mistral-large-latest`, `mistral-small-latest`, `codestral-latest`, `open-mixtral-8x7b`, `open-mistral-7b`), with conversation history.
- Upload PDF or text documents and ask questions about them (retrieval-augmented generation).
- Streaming answers, rendered as Markdown with syntax-highlighted code.
- Index status and a button to clear the indexed documents.

## Architecture

```
React (Vite, Tailwind)  ──HTTP──>  FastAPI backend  ──>  Mistral API (chat + mistral-embed)
                                         │
                                         └──> FAISS in-memory index (1,024-dim embeddings)
```

| Endpoint | Role |
|---|---|
| `POST /upload` | Extract text (PDF via pypdf), chunk it (1,000 characters, 200 overlap), embed and index it |
| `POST /api/chat` | Retrieve relevant chunks and stream the model's answer |
| `GET /status` | Number of indexed chunks and documents |
| `POST /clear` | Empty the index |

## How to run

You need a Mistral API key from [console.mistral.ai](https://console.mistral.ai).

**Backend**

```bash
cd backend
pip install -r requirements.txt
export MISTRAL_API_KEY="your-key"      # on Windows: set MISTRAL_API_KEY=your-key
uvicorn main:app --reload --port 8000
```

**Frontend**

```bash
cd frontend
npm install
npm run dev
```

Then open the address shown by Vite (usually http://localhost:5173).

## Limits

The index lives in memory, so it is emptied when the backend restarts. This is a learning project, not a production service.

## Tools

Python, FastAPI, Mistral AI, FAISS, pypdf, React, Vite, Tailwind CSS.
