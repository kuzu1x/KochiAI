import sys
import os

# Allow importing llm_provider from the engine root when run as a script.
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import anthropic
from llm_provider import LLMProvider


class ClaudeProvider(LLMProvider):
    """Anthropic Claude via the Messages API."""

    def __init__(self, api_key: str, model: str = "claude-sonnet-4-6") -> None:
        self._client = anthropic.Anthropic(api_key=api_key)
        self._model  = model

    def complete(self, system: str, messages: list[dict]) -> str:
        response = self._client.messages.create(
            model=self._model,
            max_tokens=2048,
            system=system,
            messages=messages,
        )
        return response.content[0].text
