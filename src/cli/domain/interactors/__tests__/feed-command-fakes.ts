import * as http from 'node:http';
import type { AddressInfo } from 'node:net';

import { vi } from 'vitest';

import type { IFeedPresenter } from '@/cli/domain/ports/presenters/i-feed-presenter';

export function fakeFeedPresenter() {
  return {
    presentFeedCreated: vi.fn(),
    presentFeeds: vi.fn(),
    presentListening: vi.fn(),
    presentMessage: vi.fn(),
    presentPublished: vi.fn(),
    presentError: vi.fn(),
  } satisfies IFeedPresenter;
}

/** One request a command sent to the stand-in. */
export interface FeedRouteRequest {
  readonly method: string;
  readonly url: string;
  readonly body: string;
}

/**
 * A stand-in for the feed routes of `walde dev` on a free port. A test sets
 * what a request is answered; the routes themselves, and the sentences they
 * refuse with, are covered by the SDK's `walde-dev-server-feeds.spec.ts`.
 */
export class FeedRouteServer {
  readonly requests: FeedRouteRequest[] = [];
  answer: (request: FeedRouteRequest, response: http.ServerResponse) => void = (_request, response) => response.end();
  private readonly server = http.createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => { body += chunk.toString(); });
    request.on('end', () => {
      const received = { method: request.method ?? '', url: request.url ?? '', body };
      this.requests.push(received);
      this.answer(received, response);
    });
  });

  get port(): number {
    return (this.server.address() as AddressInfo).port;
  }

  async start(): Promise<void> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  refuse(status: number, code: string, error: string): void {
    this.answer = (_request, response) => {
      response.statusCode = status;
      response.end(JSON.stringify({ code, error }));
    };
  }

  /** Answers every request with these documents, one per line, and keeps the response open unless `ends`. */
  stream(documents: readonly unknown[], ends: boolean): void {
    this.answer = (_request, response) => {
      response.flushHeaders();
      for (const document of documents) {
        response.write(`${JSON.stringify(document)}\n`);
      }
      if (ends) {
        response.end();
      }
    };
  }
}
