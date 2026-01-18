import os
from typing import List, Dict
from datetime import datetime, timedelta
from fastapi import FastAPI
from pydantic import BaseModel
from openai import OpenAI

# ====== Réglages ======
MODEL = "gpt-5"
SYSTEM_PROMPT = (
    "Tu es un assistant utile, clair et concis. "
    "Si tu ne sais pas, tu le dis. "
    "Tu poses une question courte si nécessaire."
)
MAX_TURNS_TO_KEEP = 24

def trim_conversation(convo: List[Dict[str, str]], max_turns: int) -> List[Dict[str, str]]:
    system = [m for m in convo if m.get("role") == "system"][:1]
    rest = [m for m in convo if m.get("role") != "system"]
    if len(rest) <= max_turns * 2:
        return system + rest
    return system + rest[-max_turns * 2 :]

# ====== API ======
app = FastAPI()

# Mémoire simple en RAM par "username"
# (si tu veux persister en SQLite, je te le fais après)
MEM = {}

class AskBody(BaseModel):
    username: str = "inconnu"
    prompt: str

@app.post("/ask")
def ask(body: AskBody):
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        return {"ok": False, "error": "OPENAI_API_KEY manquant (variable d'environnement)."}

    client = OpenAI(api_key=api_key)

    username = body.username.strip() or "inconnu"
    prompt = body.prompt.strip()
    if not prompt:
        return {"ok": False, "error": "Prompt vide."}

    convo = MEM.get(username)
    if not convo:
        convo = [{"role": "system", "content": SYSTEM_PROMPT}]

    convo.append({"role": "user", "content": prompt})
    convo = trim_conversation(convo, MAX_TURNS_TO_KEEP)

    # Réponse (sans streaming pour simplifier HTTP)
    r = client.responses.create(model=MODEL, input=convo)
    answer = (r.output_text or "").strip()

    convo.append({"role": "assistant", "content": answer})
    MEM[username] = convo

    return {"ok": True, "answer": answer}
