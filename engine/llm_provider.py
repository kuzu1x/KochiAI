"""
Provider-agnostic LLM interface.

Feature code calls LLMProvider.complete() — it never imports an SDK directly.
Swap models or route by tier by changing which concrete provider is wired in.
"""
from abc import ABC, abstractmethod


class LLMProvider(ABC):
    @abstractmethod
    def complete(self, system: str, messages: list[dict]) -> str:
        """Run a completion.

        Args:
            system:   The system prompt.
            messages: Conversation turns — list of {"role": "user"|"assistant",
                      "content": str}.
        Returns:
            The assistant's response text.
        """
