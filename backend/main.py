import os
import io
import json
from typing import List, Optional
import numpy as np
import faiss
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from mistralai import Mistral

app = FastAPI(title="Mistral Q&A RAG API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MISTRAL_API_KEY = os.environ.get("MISTRAL_API_KEY", "2QRFCcPaUcDIyDPk7kD2ZXr2FsPKqGk2")
client = Mistral(api_key=MISTRAL_API_KEY) if MISTRAL_API_KEY else None

# In-memory FAISS DB
EMBEDDING_DIM = 1024 # mistral-embed dimension
index = faiss.IndexFlatL2(EMBEDDING_DIM)
documents_store = [] # Maps index to text

ALLOWED_MODELS = {
    "mistral-large-latest",
    "mistral-small-latest",
    "codestral-latest",
    "open-mixtral-8x7b",
    "open-mistral-7b",
}

class ChatRequest(BaseModel):
    message: str
    history: Optional[List[dict]] = []
    model: Optional[str] = "mistral-large-latest"

def chunk_text(text: str, chunk_size: int = 1000, overlap: int = 200) -> List[str]:
    chunks = []
    start = 0
    # Clean double spaces/newlines first to maximize context relevance
    text = " ".join(text.split())
    if not text:
        return []
    while start < len(text):
        end = start + chunk_size
        chunks.append(text[start:end])
        start = end - overlap
        if start >= len(text) - overlap:
            break
    return chunks

@app.get("/status")
async def get_status():
    return {"indexed_chunks": index.ntotal, "documents": len(documents_store)}

@app.post("/clear")
async def clear_index():
    global index, documents_store
    index = faiss.IndexFlatL2(EMBEDDING_DIM)
    documents_store.clear()
    return {"message": "Index RAG effacé avec succès.", "indexed_chunks": 0}

@app.post("/upload")
async def upload_file(file: UploadFile = File(...)):
    # Lazy init check or re-read environment variable in case it was set after launch
    global client, MISTRAL_API_KEY
    if not MISTRAL_API_KEY:
        MISTRAL_API_KEY = os.environ.get("MISTRAL_API_KEY", "")
        if MISTRAL_API_KEY:
            client = Mistral(api_key=MISTRAL_API_KEY)

    if not client:
        raise HTTPException(
            status_code=400, 
            detail="La clé API Mistral n'est pas configurée. Veuillez définir la variable d'environnement MISTRAL_API_KEY."
        )
    
    try:
        content = await file.read()
        filename = file.filename.lower()
        
        if filename.endswith(".pdf"):
            import pypdf
            pdf_file = io.BytesIO(content)
            reader = pypdf.PdfReader(pdf_file)
            text = ""
            for page in reader.pages:
                page_text = page.extract_text()
                if page_text:
                    text += page_text + "\n"
            if not text.strip():
                raise ValueError("Le fichier PDF semble vide ou illisible.")
        else:
            text = content.decode("utf-8", errors="ignore")
            if not text.strip():
                raise ValueError("Le fichier texte est vide.")
        
        # Simple chunking
        chunks = chunk_text(text)
        if not chunks:
            return {"message": "Aucun contenu textuel n'a pu être extrait.", "chunks": 0}
        
        # Embed chunks in batches of 16 to avoid request limits
        batch_size = 16
        embeddings = []
        for i in range(0, len(chunks), batch_size):
            batch = chunks[i:i+batch_size]
            response = await client.embeddings.create_async(
                model="mistral-embed",
                inputs=batch
            )
            embeddings.extend([item.embedding for item in response.data])
        
        embeddings_np = np.array(embeddings).astype("float32")
        
        # Store in FAISS
        index.add(embeddings_np)
        documents_store.extend(chunks)
        
        return {
            "message": f"Indexation réussie : {len(chunks)} fragments extraits de '{file.filename}'.",
            "chunks": len(chunks)
        }
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Erreur d'indexation : {str(e)}")

@app.post("/api/chat")
async def chat_endpoint(req: ChatRequest):
    global client, MISTRAL_API_KEY
    if not MISTRAL_API_KEY:
        MISTRAL_API_KEY = os.environ.get("MISTRAL_API_KEY", "")
        if MISTRAL_API_KEY:
            client = Mistral(api_key=MISTRAL_API_KEY)

    if not client:
        raise HTTPException(
            status_code=400, 
            detail="La clé API Mistral n'est pas configurée. Veuillez définir la variable d'environnement MISTRAL_API_KEY."
        )
    
    query = req.message
    
    # RAG: Retrieve context
    context = ""
    if index.ntotal > 0:
        try:
            emb_res = await client.embeddings.create_async(
                model="mistral-embed",
                inputs=[query]
            )
            query_emb = np.array(emb_res.data[0].embedding).astype("float32").reshape(1, -1)
            k = min(4, index.ntotal)
            distances, indices = index.search(query_emb, k)
            
            # Filter and join retrieved texts
            retrieved_docs = []
            for i in indices[0]:
                if 0 <= i < len(documents_store):
                    retrieved_docs.append(documents_store[i])
            context = "\n\n---\n\n".join(retrieved_docs)
        except Exception as e:
            print("Error retrieving context:", e)
    
    # Construct prompt
    system_prompt = (
        "Vous êtes 'Mistral-Expert', un assistant IA de haut niveau, expert et architecte spécialisé dans l'écosystème Mistral AI.\n"
        "Votre rôle est d'apporter des réponses précises, techniques et professionnelles concernant les modèles, les APIs, les benchmarks, "
        "les papiers de recherche et l'implémentation de code liés à Mistral AI.\n\n"
        "Consignes cruciales :\n"
        "1. Utilisez au maximum le contexte fourni issu des documents téléversés par l'utilisateur pour formuler votre réponse.\n"
        "2. Si l'information recherchée ne figure pas dans le contexte mais fait partie des connaissances générales sur Mistral AI "
        "(ex. architecture MoE, modèles Mistral 7B/Mixtral/Large, Codestral, API, etc.), répondez précisément avec vos connaissances.\n"
        "3. Formatez richement vos réponses en Markdown : utilisez des tableaux structurés pour les benchmarks comparatifs, des listes fluides, "
        "et des blocs de code valides (Python/JS/Bash) avec les spécifications de langage correspondantes.\n"
    )
    
    if context:
        system_prompt += f"\nCONTEXTE DE DOCUMENTATION RETROUVÉ :\n{context}\n"
        
    messages = [{"role": "system", "content": system_prompt}]
    
    # Add history
    for msg in req.history:
        # Normalize roles
        role = msg.get("role", "user")
        if role not in ["user", "assistant", "system"]:
            role = "user"
        messages.append({"role": role, "content": msg.get("content", "")})
        
    messages.append({"role": "user", "content": query})
    
    chosen_model = req.model if req.model in ALLOWED_MODELS else "mistral-large-latest"

    async def stream_generator():
        try:
            response = await client.chat.stream_async(
                model=chosen_model,
                messages=messages
            )
            async for chunk in response:
                if chunk.data.choices[0].delta.content is not None:
                    content = chunk.data.choices[0].delta.content
                    yield f"data: {json.dumps({'content': content})}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            # Send structured error back through the stream
            err_msg = str(e)
            if "Unauthorized" in err_msg or "401" in err_msg:
                err_msg = "Clé API Mistral invalide ou non autorisée."
            elif "Rate Limit" in err_msg or "429" in err_msg:
                err_msg = "Limite de requêtes API Mistral atteinte. Veuillez patienter."
            yield f"data: {json.dumps({'error': err_msg})}\n\n"
 
    return StreamingResponse(stream_generator(), media_type="text/event-stream")
