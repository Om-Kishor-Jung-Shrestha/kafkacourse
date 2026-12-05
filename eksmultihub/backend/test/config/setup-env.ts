/**
 * Runs before every test file in every suite (Jest `setupFiles`). Pins the environment so tests are deterministic
 * and can never reach a developer or production system.
 */
process.env.NODE_ENV = 'test';
process.env.DAPR_ENABLED = 'false'; // events are delivered in-process; no Dapr sidecar needed
process.env.JWT_ACCESS_SECRET ??= 'test_access_secret_min_32_chars_xxxxxxxx';
process.env.JWT_REFRESH_SECRET ??= 'test_refresh_secret_min_32_chars_xxxxxxx';
// Never inherit a real Google/Stripe/S3 configuration from the developer's shell.
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.GOOGLE_CLIENT_SECRET;

// Rate limiting is covered by its own specs (which switch it on explicitly); every other suite must not trip over it.
process.env.RATE_LIMIT_ENABLED = 'false';
