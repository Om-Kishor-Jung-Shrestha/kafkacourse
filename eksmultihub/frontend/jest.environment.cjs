/* eslint-disable */
/**
 * Test environment for the *integration* project: jest-fixed-jsdom (jsdom + Node's fetch/Request/Response, which MSW 2 needs)
 * plus Node's own AbortController / AbortSignal.
 *
 * Why: RTK Query creates `new AbortController()` for every request. In a jsdom environment that is jsdom's class, but `fetch`
 * is Node's (undici). Newer Node versions (24+) validate `init.signal` strictly and reject the foreign object with
 *   "RequestInit: Expected signal ("AbortSignal {}") to be an instance of AbortSignal"
 * so EVERY request fails, data never loads and the tests time out. Node 22 (Docker image, .nvmrc) happened to tolerate it.
 * Using Node's classes on both sides works on every Node version.
 */
const mod = require('jest-fixed-jsdom');
const FixedJSDOMEnvironment = mod.default || mod;

class AbortAwareEnvironment extends FixedJSDOMEnvironment {
  constructor(...args) {
    super(...args);
    // This constructor runs in the outer (Node) realm, so these are Node's own classes.
    this.global.AbortController = AbortController;
    this.global.AbortSignal = AbortSignal;
  }
}

module.exports = AbortAwareEnvironment;
