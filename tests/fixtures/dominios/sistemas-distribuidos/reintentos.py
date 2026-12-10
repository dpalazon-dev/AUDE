"""Retry helper of an invented client library, written only for these examples."""

MAX_ATTEMPTS = 4
BASE_DELAY_MS = 50


def delay_before(attempt: int) -> int:
    # The wait doubles after every failed attempt and is capped at two seconds.
    return min(BASE_DELAY_MS * 2 ** (attempt - 1), 2000)


def should_retry(error, idempotent: bool) -> bool:
    # A request that may have changed state is retried only if it is idempotent.
    return idempotent and error.is_transient
