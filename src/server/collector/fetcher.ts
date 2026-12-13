import "server-only";
import { gunzipSync } from "node:zlib";
import { ALLOW_ALL, DISALLOW_ALL, parseRobots, type RobotsRules } from "./robots";

/**
 * Polite HTTP client for shop pages (D-022): one request at a time per host, a minimum interval
 * (raised by robots.txt crawl-delay), robots.txt checked before every request and redirect, size
 * and time limits, and an honest User-Agent. A host that rate-limits or blocks us is left alone
 * for the rest of the run: blocks are never worked around.
 */
export type FetchOutcome =
  | { readonly kind: "ok"; readonly status: number; readonly url: string; readonly body: string }
  | { readonly kind: "not_found"; readonly status: number }
  | { readonly kind: "robots_disallowed" }
  | { readonly kind: "blocked"; readonly reason: string }
  | { readonly kind: "error"; readonly status: number | null; readonly reason: string };

export interface FetcherOptions {
  readonly userAgent: string;
  /** Product token matched against robots.txt user-agent lines. */
  readonly productToken: string;
  readonly fetchImpl?: typeof fetch;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
  readonly timeoutMs?: number;
  readonly maxBytes?: number;
  /** Default minimum interval between requests to one host. */
  readonly defaultIntervalMs?: number;
}

interface HostState {
  robots: RobotsRules | null;
  intervalMs: number;
  nextAt: number;
  blocked: string | null;
  chain: Promise<unknown>;
}

const CHALLENGE = /attention required! \| cloudflare|cf-chl-|just a moment\.\.\.|captcha/i;

export class PoliteFetcher {
  private readonly hosts = new Map<string, HostState>();
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly timeoutMs: number;
  private readonly maxBytes: number;
  private readonly defaultIntervalMs: number;
  /** Requests actually sent, for run statistics. */
  requests = 0;

  constructor(private readonly options: FetcherOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = options.now ?? Date.now;
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.maxBytes = options.maxBytes ?? 8 * 1024 * 1024;
    this.defaultIntervalMs = options.defaultIntervalMs ?? 6_000;
  }

  private host(origin: string): HostState {
    let state = this.hosts.get(origin);
    if (!state) {
      state = {
        robots: null,
        intervalMs: this.defaultIntervalMs,
        nextAt: 0,
        blocked: null,
        chain: Promise.resolve(),
      };
      this.hosts.set(origin, state);
    }
    return state;
  }

  /** Sets the shop's minimum interval; a robots.txt crawl-delay can only make it longer. */
  setMinInterval(origin: string, intervalMs: number): void {
    const state = this.host(origin);
    state.intervalMs = Math.max(intervalMs, (state.robots?.crawlDelaySeconds ?? 0) * 1000);
  }

  blockedReason(origin: string): string | null {
    return this.host(origin).blocked;
  }

  /** Runs `task` after the host's previous request and its interval. */
  private paced<T>(origin: string, task: () => Promise<T>): Promise<T> {
    const state = this.host(origin);
    const run = state.chain.then(async () => {
      const wait = state.nextAt - this.now();
      if (wait > 0) await this.sleep(wait);
      try {
        return await task();
      } finally {
        state.nextAt = this.now() + state.intervalMs;
      }
    });
    state.chain = run.catch(() => undefined);
    return run;
  }

  private async raw(
    url: string,
    maxBytes = this.maxBytes,
  ): Promise<{ status: number; headers: Headers; bytes: Uint8Array } | { error: string }> {
    this.requests += 1;
    try {
      const response = await this.fetchImpl(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: {
          "user-agent": this.options.userAgent,
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5",
          "accept-language": "en",
        },
      });
      const reader = response.body?.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > maxBytes) {
            await reader.cancel();
            return { error: `response larger than ${maxBytes} bytes` };
          }
          chunks.push(value);
        }
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return { status: response.status, headers: response.headers, bytes };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  /** Loads robots.txt for an origin (once per fetcher). 4xx = no rules; 401/403/429 = blocked. */
  async robots(origin: string): Promise<RobotsRules> {
    const state = this.host(origin);
    if (state.robots) return state.robots;
    const result = await this.paced(origin, () => this.raw(`${origin}/robots.txt`));
    if ("error" in result) {
      state.robots = DISALLOW_ALL;
      state.blocked = `robots.txt unreachable: ${result.error}`;
    } else if ([401, 403, 429].includes(result.status)) {
      state.robots = DISALLOW_ALL;
      state.blocked = `robots.txt answered ${result.status}: the site blocks automated access`;
    } else if (result.status >= 500) {
      state.robots = DISALLOW_ALL;
      state.blocked = `robots.txt answered ${result.status}`;
    } else if (result.status >= 400) {
      state.robots = ALLOW_ALL;
    } else {
      state.robots = parseRobots(new TextDecoder().decode(result.bytes), this.options.productToken);
    }
    if (state.robots.crawlDelaySeconds) {
      state.intervalMs = Math.max(state.intervalMs, state.robots.crawlDelaySeconds * 1000);
      // The robots.txt request itself counts: the next one waits the full crawl-delay.
      state.nextAt = Math.max(state.nextAt, this.now() + state.intervalMs);
    }
    return state.robots;
  }

  /** GET with robots.txt, pacing, redirects (same site only) and block detection. */
  async get(
    url: string,
    options: { maxBytes?: number } = {},
    redirects = 0,
  ): Promise<FetchOutcome> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return { kind: "error", status: null, reason: "invalid URL" };
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { kind: "error", status: null, reason: "unsupported protocol" };
    }
    const origin = parsed.origin;
    const robots = await this.robots(origin);
    const state = this.host(origin);
    if (state.blocked) return { kind: "blocked", reason: state.blocked };
    if (!robots.isAllowed(parsed.pathname + parsed.search)) return { kind: "robots_disallowed" };

    let result = await this.paced(origin, () => this.raw(url, options.maxBytes));
    if ("error" in result || result.status >= 500) {
      if (!("error" in result) && result.status === 503 && this.isChallenge(result.bytes)) {
        state.blocked = "the site answered with a bot challenge";
        return { kind: "blocked", reason: state.blocked };
      }
      result = await this.paced(origin, () => this.raw(url, options.maxBytes)); // one retry
    }
    if ("error" in result) return { kind: "error", status: null, reason: result.error };

    const { status } = result;
    if (status >= 300 && status < 400) {
      const location = result.headers.get("location");
      if (!location || redirects >= 3)
        return { kind: "error", status, reason: "redirect loop or missing location" };
      const target = new URL(location, url);
      if (target.hostname.replace(/^www\./, "") !== parsed.hostname.replace(/^www\./, "")) {
        return { kind: "error", status, reason: `redirects to another site (${target.hostname})` };
      }
      return this.get(target.toString(), options, redirects + 1);
    }
    if (status === 404 || status === 410) return { kind: "not_found", status };
    if (status === 429 || status === 401 || status === 403) {
      state.blocked =
        status === 429 ? "rate limited (429): stopped for this run" : `access denied (${status})`;
      return { kind: "blocked", reason: state.blocked };
    }
    if (status !== 200) return { kind: "error", status, reason: `HTTP ${status}` };

    let bytes = result.bytes;
    if (parsed.pathname.endsWith(".gz") || (bytes[0] === 0x1f && bytes[1] === 0x8b)) {
      try {
        bytes = gunzipSync(bytes);
      } catch {
        return { kind: "error", status, reason: "invalid gzip" };
      }
    }
    const body = new TextDecoder("utf-8").decode(bytes);
    if (this.isChallengeText(body)) {
      state.blocked = "the site answered with a bot challenge";
      return { kind: "blocked", reason: state.blocked };
    }
    return { kind: "ok", status, url, body };
  }

  private isChallenge(bytes: Uint8Array): boolean {
    return this.isChallengeText(new TextDecoder().decode(bytes.slice(0, 20_000)));
  }

  private isChallengeText(text: string): boolean {
    return (
      CHALLENGE.test(text.slice(0, 20_000)) &&
      /cloudflare|captcha|challenge/i.test(text.slice(0, 20_000))
    );
  }
}
