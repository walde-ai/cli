import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ISpinnerComponent } from '@/cli/domain/ports/presenters/components/i-spinner-component';
import { DefaultPresenterConfig } from '@/cli/infra/presenters/default-presenter-config';
import { FrontendContentPresenterV1 } from '@/cli/infra/presenters/frontend-content-presenter-v1';

const spinner: ISpinnerComponent = { start: vi.fn(), stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() };

describe('FrontendContentPresenterV1', () => {
  let lines: string[];

  beforeEach(() => {
    lines = [];
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(' '));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows each part by its format part type, not as Raw', () => {
    new FrontendContentPresenterV1(spinner, DefaultPresenterConfig).showContent({
      name: 'Hello',
      key: 'hello',
      format: { id: 'post', name: 'Post' },
      parts: {
        body: { formatPart: { name: 'markdown' }, data: 'First paragraph with a **bold** word.\nSecond line.' },
        metadata: { formatPart: { name: 'keyvalue' }, data: { author: 'Ada', tags: ['a', 'b'] } },
        extra: { formatPart: { name: 'keyvalue' }, data: {} },
        subtitle: { formatPart: { name: 'string' }, data: 'A subtitle' },
        rating: { formatPart: { name: 'number' }, data: 4 },
      },
    } as never);

    const output = lines.join('\n');
    expect(output).not.toContain('Raw:');
    expect(output).toContain('   Type: Markdown');
    expect(output).toContain('   First paragraph with a **bold** word.\n   Second line.');
    expect(output).toContain('   Type: Key-Value');
    expect(output).toContain('   author: Ada');
    expect(output).toContain('   tags: ["a","b"]');
    expect(output).toContain('   (empty)');
    expect(output).toContain('   Type: String');
    expect(output).toContain('   Value: A subtitle');
    expect(output).toContain('   Type: number');
    expect(output).toContain('   Value: 4');
  });
});
