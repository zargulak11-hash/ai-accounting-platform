"""The authenticated caller, as seen by services.

The FastAPI dependency that produces a ``Principal`` from a Bearer token lives in ``app.api.deps``
(it needs the database); services only depend on this small value object.
"""

import uuid
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Principal:
    user_id: uuid.UUID
    session_id: uuid.UUID
