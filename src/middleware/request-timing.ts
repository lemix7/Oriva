import { AsyncLocalStorage } from "node:async_hooks";
import { performance } from "node:perf_hooks";
import type { RequestHandler } from "express";

const timings = new AsyncLocalStorage<Map<string, number>>();

export async function measure<T>(name: string, operation: () => Promise<T>): Promise<T> {
  const current = timings.getStore();
  if (!current) return operation();
  const start = performance.now();
  try {
    return await operation();
  } finally {
    current.set(name, (current.get(name) ?? 0) + performance.now() - start);
  }
}

export const requestTiming: RequestHandler = (req, res, next) => {
  const start = performance.now();
  const current = new Map<string, number>();
  timings.run(current, () => {
    const writeHeader = () => {
      const entries = [...current].map(([name, duration]) => `${name};dur=${duration.toFixed(1)}`);
      entries.push(`total;dur=${(performance.now() - start).toFixed(1)}`);
      res.setHeader("Server-Timing", entries.join(", "));
    };
    const originalWriteHead = res.writeHead;
    res.writeHead = function (...args: Parameters<typeof originalWriteHead>) {
      if (!res.headersSent) writeHeader();
      return originalWriteHead.apply(res, args);
    } as typeof originalWriteHead;
    res.once("finish", () => {
      const duration = performance.now() - start;
      if (duration >= 250) {
        console.info(JSON.stringify({
          event: "slow_request",
          method: req.method,
          route: req.route?.path ?? "unmatched",
          status: res.statusCode,
          durationMs: Number(duration.toFixed(1)),
          timingsMs: Object.fromEntries([...current].map(([key, value]) => [key, Number(value.toFixed(1))])),
          requestId: res.locals.requestId,
        }));
      }
    });
    next();
  });
};
