"""Embeddings with an offline, deterministic fallback.

Same shape as ``llm_provider`` / ``coaching_service.select_provider``: feature code asks for
an ``Embedder``; selection is env-driven, offline-first.

- ``HashingEmbedder`` - deterministic, no deps, no network. Used in tests and whenever the LLM
  is disabled or no key is set. Lexical overlap drives similarity: good enough to prove the
  retrieval mechanics end-to-end without spending a cent.
- ``GeminiEmbedder`` - real semantic embeddings via google-genai (lazy-imported), when a key is
  present.

The SAME embedder must build and query an index (the vectors aren't comparable across models),
so the store records which embedder produced it and ``retrieval`` checks for a mismatch.
"""
from __future__ import annotations

import hashlib
import math
import os
import re
from abc import ABC, abstractmethod

_TOKEN = re.compile(r"[a-z0-9]+")


def _normalize(vec: list[float]) -> list[float]:
    norm = math.sqrt(sum(x * x for x in vec)) or 1.0
    return [x / norm for x in vec]


class Embedder(ABC):
    name: str = "embedder"
    dim: int = 0

    @abstractmethod
    def embed(self, texts: list[str]) -> list[list[float]]:
        """Return one L2-normalized vector per input text."""


class HashingEmbedder(Embedder):
    """Bag-of-words hashing trick -> fixed-dim, L2-normalized vectors. Deterministic, offline."""

    name = "hashing-v1"

    def __init__(self, dim: int = 256):
        self.dim = dim

    def _embed_one(self, text: str) -> list[float]:
        vec = [0.0] * self.dim
        for tok in _TOKEN.findall(text.lower()):
            h = int(hashlib.md5(tok.encode()).hexdigest(), 16)
            vec[h % self.dim] += 1.0 if (h >> 8) & 1 else -1.0
        return _normalize(vec)

    def embed(self, texts: list[str]) -> list[list[float]]:
        return [self._embed_one(t) for t in texts]


class GeminiEmbedder(Embedder):
    """Real embeddings via google-genai. The SDK is lazy-imported so this module loads without it.

    ``text-embedding-004`` was retired (404s on the current API version); replaced with
    ``gemini-embedding-001`` (confirmed live via ``client.models.list()`` against the
    installed SDK - not guessed). Its default output dimensionality isn't pinned in the
    SDK's model metadata and wasn't confirmed by an actual call (billing blocked - see
    ENG-002 completion report), so rather than trust an unverified default we pin
    ``output_dimensionality`` explicitly to 768 - the dim the store already assumes and
    the retired model produced. Supported per Google's Matryoshka truncation docs for
    this model family; re-verify the first time this actually runs against a funded key.
    """

    name = "gemini-embedding-001"
    dim = 768

    def __init__(self, model: str = "gemini-embedding-001"):
        self.model = model
        self._client = None

    def _ensure_client(self):
        if self._client is None:
            from google import genai  # lazy import - only when actually embedding
            self._client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
        return self._client

    def embed(self, texts: list[str]) -> list[list[float]]:
        from google.genai import types  # lazy import, mirrors the client import above

        client = self._ensure_client()
        config = types.EmbedContentConfig(output_dimensionality=self.dim)
        out: list[list[float]] = []
        for text in texts:
            resp = client.models.embed_content(model=self.model, contents=text, config=config)
            out.append(_normalize(list(resp.embeddings[0].values)))
        return out


def select_embedder() -> Embedder:
    """Offline-first selection, mirroring ``select_provider``:
    LLM disabled or ``KB_EMBEDDER=hashing`` or no Gemini key -> deterministic fallback;
    otherwise real Gemini embeddings."""
    if os.getenv("COACH_DISABLE_LLM") == "1":
        return HashingEmbedder()
    if os.getenv("KB_EMBEDDER", "").lower() == "hashing":
        return HashingEmbedder()
    if os.getenv("GEMINI_API_KEY"):
        return GeminiEmbedder()
    return HashingEmbedder()
