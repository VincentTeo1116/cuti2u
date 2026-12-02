// Circuit breaker: opens after `threshold` consecutive failures, retries after `cooldownMs`.
// Clock is injectable so it can be unit-tested. State is per Worker isolate (best effort).

export function createBreaker({ threshold = 5, cooldownMs = 30000, now = () => Date.now() } = {}) {
  let fails = 0;
  let openUntil = 0;
  return {
    allow() {
      return now() >= openUntil; // after the cooldown one trial request is allowed (half-open)
    },
    success() {
      fails = 0;
      openUntil = 0;
    },
    failure() {
      fails += 1;
      if (fails >= threshold) {
        openUntil = now() + cooldownMs;
        fails = threshold - 1; // a failed trial re-opens immediately
      }
    },
    state() {
      return { fails, open: now() < openUntil };
    },
  };
}
