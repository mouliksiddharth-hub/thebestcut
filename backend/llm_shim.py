"""
Drop-in replacement for emergentintegrations.llm.chat using direct Gemini API.

Exposes LlmChat, UserMessage, ImageContent classes with the same interface
used throughout the codebase, but always routes to Google Gemini via the
google-genai SDK using the project's own GEMINI_API_KEY.

Provider/model arguments passed via with_model() are ignored — everything
runs on gemini-2.5-flash (configurable via GEMINI_MODEL env var).
"""

import os
import base64
import asyncio
import logging
from typing import List, Optional, Any

from google import genai
from google.genai import types as genai_types

logger = logging.getLogger("llm_shim")

DEFAULT_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")


class ImageContent:
    """Wraps a base64-encoded image for multimodal input."""
    def __init__(self, image_base64: str, mime_type: str = "image/jpeg"):
        self.image_base64 = image_base64
        self.mime_type = mime_type


class UserMessage:
    """A user-authored message, optionally with images attached."""
    def __init__(self, text: str = "", file_contents: Optional[List[Any]] = None):
        self.text = text or ""
        self.file_contents = file_contents or []


class LlmChat:
    """
    Thin async wrapper mimicking emergentintegrations.llm.chat.LlmChat.

    Usage:
        chat = LlmChat(api_key=..., session_id=..., system_message=...)
        chat.with_model("gemini", "gemini-2.5-flash")  # arguments ignored
        response = await chat.send_message(UserMessage(text="Hello"))
    """

    def __init__(
        self,
        api_key: str,
        session_id: Optional[str] = None,
        system_message: Optional[str] = None,
    ):
        self.api_key = api_key or os.environ.get("GEMINI_API_KEY", "")
        self.session_id = session_id or ""
        self.system_message = system_message or ""
        self.model_name = DEFAULT_MODEL
        self._history: List[UserMessage] = []
        self._client = genai.Client(api_key=self.api_key) if self.api_key else None

    def with_model(self, provider: str = "gemini", model: Optional[str] = None):
        """Provider arg is ignored; model name kept if it's a Gemini model, else default."""
        if model and model.lower().startswith("gemini"):
            # Map deprecated gemini-2.0-flash requests to 2.5-flash as well
            self.model_name = model if "2.5" in model or "3" in model else DEFAULT_MODEL
        else:
            self.model_name = DEFAULT_MODEL
        return self

    def add_message(self, message: UserMessage):
        """Append a message to the conversation history (no API call)."""
        self._history.append(message)
        return self

    def _message_to_parts(self, message: UserMessage) -> List[Any]:
        parts: List[Any] = []
        if message.text:
            parts.append(message.text)
        for fc in (message.file_contents or []):
            if isinstance(fc, ImageContent):
                try:
                    data = base64.b64decode(fc.image_base64)
                    parts.append(
                        genai_types.Part.from_bytes(data=data, mime_type=fc.mime_type)
                    )
                except Exception as e:
                    logger.error(f"Failed to decode image for Gemini: {e}")
        return parts

    def _build_contents(self, new_message: UserMessage) -> List[Any]:
        contents: List[Any] = []
        for hist in self._history:
            hist_parts = self._message_to_parts(hist)
            if hist_parts:
                contents.append(genai_types.Content(role="user", parts=[
                    genai_types.Part.from_text(text=p) if isinstance(p, str) else p
                    for p in hist_parts
                ]))
        new_parts = self._message_to_parts(new_message)
        if new_parts:
            contents.append(genai_types.Content(role="user", parts=[
                genai_types.Part.from_text(text=p) if isinstance(p, str) else p
                for p in new_parts
            ]))
        return contents

    async def send_message(self, message: UserMessage) -> str:
        """Send a message and return the response text. Retries on transient 503/429."""
        if not self._client:
            raise RuntimeError("GEMINI_API_KEY is not configured")

        contents = self._build_contents(message)
        config = None
        if self.system_message:
            config = genai_types.GenerateContentConfig(
                system_instruction=self.system_message
            )

        def _blocking_call():
            return self._client.models.generate_content(
                model=self.model_name,
                contents=contents,
                config=config,
            )

        last_err = None
        for attempt in range(4):  # 0,1,2,3 => up to 4 tries
            try:
                response = await asyncio.to_thread(_blocking_call)
                text = getattr(response, "text", None) or ""
                self._history.append(message)
                return text
            except Exception as e:
                last_err = e
                msg = str(e)
                # Retry on transient errors only
                transient = ("503" in msg or "UNAVAILABLE" in msg
                             or "429" in msg or "RESOURCE_EXHAUSTED" in msg
                             or "overloaded" in msg.lower())
                if not transient or attempt == 3:
                    logger.error(f"Gemini API call failed (final): {e}")
                    raise
                wait = 2 ** attempt  # 1, 2, 4 seconds
                logger.warning(f"Gemini transient error (attempt {attempt+1}/4) — retrying in {wait}s: {e}")
                await asyncio.sleep(wait)
        raise last_err  # unreachable
