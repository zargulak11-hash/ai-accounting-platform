"""SMS delivery for password recovery (Module 01.1-C, decision D-06).

No real SMS provider is selected or integrated (Directive §20: do not claim SMS works). Available providers:

* ``disabled`` (default): recovery is unavailable; the API answers 503 RECOVERY_UNAVAILABLE for every phone.
* ``fake``: keeps messages in an in-memory outbox for local development and automated tests. Refused by the
  settings validation in staging/production.

A real provider implements ``SmsSender`` and is added here after the PO selects it. Message bodies contain
the one-time code, so senders must never log them.
"""

import logging
import threading
from dataclasses import dataclass
from typing import Protocol

from app.core.config import SmsProvider, get_settings

logger = logging.getLogger("finlediq.sms")


@dataclass(frozen=True, slots=True)
class SmsMessage:
    phone: str
    body: str


class SmsSender(Protocol):
    @property
    def available(self) -> bool: ...

    def send(self, message: SmsMessage) -> None: ...


class DisabledSmsSender:
    available = False

    def send(self, message: SmsMessage) -> None:  # pragma: no cover - never called when unavailable
        msg = "SMS delivery is not configured."
        raise RuntimeError(msg)


class FakeSmsSender:
    """In-memory outbox (local/test only). Nothing is logged."""

    available = True

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._outbox: list[SmsMessage] = []

    def send(self, message: SmsMessage) -> None:
        with self._lock:
            self._outbox.append(message)

    def messages_to(self, phone: str) -> list[SmsMessage]:
        with self._lock:
            return [m for m in self._outbox if m.phone == phone]

    def clear(self) -> None:
        with self._lock:
            self._outbox.clear()


_fake_sender = FakeSmsSender()
_disabled_sender = DisabledSmsSender()


def fake_sms_outbox() -> FakeSmsSender:
    return _fake_sender


def get_sms_sender() -> SmsSender:
    if get_settings().sms_provider is SmsProvider.FAKE:
        return _fake_sender
    return _disabled_sender


def deliver(sender: SmsSender, message: SmsMessage) -> None:
    """Background-task entry point: delivery failures are logged without the phone number or the body."""
    try:
        sender.send(message)
    except Exception:
        logger.exception("SMS delivery failed")
