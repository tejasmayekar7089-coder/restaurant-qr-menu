import logging
import re

_REDACT_PATTERNS = [
    re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE),
    re.compile(
        r"((?:password|token|secret|authorization|tracking_token|recovery_secret)\s*[:=]\s*)([^\s,;]+)",
        re.IGNORECASE,
    ),
]


class SecretRedactingFilter(logging.Filter):
    """Mask accidental credentials or tokens if ever formatted into log strings."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            sanitized = record.msg
            for pattern in _REDACT_PATTERNS:
                sanitized = pattern.sub(r"\1[REDACTED]", sanitized)
            record.msg = sanitized
        return True


def configure_logging(level: str = "INFO") -> None:
    """Configure application logging cleanly without exposing secrets."""
    numeric_level = getattr(logging, level.upper(), logging.INFO)
    root_logger = logging.getLogger()
    if not root_logger.handlers:
        logging.basicConfig(
            level=numeric_level,
            format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
        )
    else:
        root_logger.setLevel(numeric_level)

    redactor = SecretRedactingFilter()
    for handler in root_logger.handlers:
        if not any(isinstance(f, SecretRedactingFilter) for f in handler.filters):
            handler.addFilter(redactor)
