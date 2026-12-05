/**
 * Environment for the REAL-BROKER suite (test/dapr): unlike the other suites Dapr stays ENABLED and points at the
 * sidecar container from docker-compose.test.yml (`events` profile). Never reaches dev infrastructure.
 */
process.env.NODE_ENV = 'test';
process.env.DAPR_ENABLED = 'true';
process.env.DAPR_HOST ??= 'daprd-test';
process.env.DAPR_HTTP_PORT ??= '3500';
process.env.DAPR_APP_PORT ??= '3002';
process.env.JWT_ACCESS_SECRET ??= 'test_access_secret_min_32_chars_xxxxxxxx';
process.env.JWT_REFRESH_SECRET ??= 'test_refresh_secret_min_32_chars_xxxxxxx';
