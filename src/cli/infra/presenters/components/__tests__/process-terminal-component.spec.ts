import { EventEmitter } from 'node:events';

import { describe, expect, it, vi } from 'vitest';

import { ProcessTerminalComponent, type TerminalProcess } from '../process-terminal-component';

interface FakeProcess {
  readonly target: TerminalProcess;
  readonly stdout: EventEmitter;
  readonly written: readonly (readonly ['out' | 'err', string])[];
  readonly exits: readonly unknown[];
}

function fakeProcess({ isTTY = false, columns = 0 } = {}): FakeProcess {
  const written: ['out' | 'err', string][] = [];
  const exits: unknown[] = [];
  const stream = (name: 'out' | 'err'): EventEmitter => Object.assign(new EventEmitter(), {
    isTTY,
    columns,
    write: (text: string) => written.push([name, text]) > 0,
  });
  const stdout = stream('out');
  const target = { stdout, stderr: stream('err'), exit: (code: unknown) => exits.push(code) } as unknown as TerminalProcess;
  return { target, stdout, written, exits };
}

describe('ProcessTerminalComponent', () => {
  it('prints the result on stdout and the rest on stderr', () => {
    const { target, written } = fakeProcess();
    const terminal = new ProcessTerminalComponent(target);
    terminal.print('one');
    terminal.printAside('two');
    expect(written).toEqual([['out', 'one\n'], ['err', 'two\n']]);
    expect(target.exitCode).toBeUndefined();
    terminal.fail();
    expect(target.exitCode).toBe(1);
  });

  it.each([
    [{ isTTY: true, columns: 80 }, 80],
    [{ isTTY: true, columns: 0 }, null],
    [{ isTTY: false, columns: 80 }, null],
  ])('knows the width of %j as %s', (stream, columns) => {
    expect(new ProcessTerminalComponent(fakeProcess(stream).target).columns).toBe(columns);
  });

  it('ends without a failure when the reader has gone, and only then', () => {
    const { target, stdout, exits } = fakeProcess();
    const terminal = new ProcessTerminalComponent(target);
    expect(stdout.listenerCount('error')).toBe(0);
    terminal.print('one');
    terminal.print('two');
    expect(stdout.listenerCount('error')).toBe(1);

    stdout.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));
    expect(exits).toEqual([0]);
    const full = Object.assign(new Error('no space'), { code: 'ENOSPC' });
    expect(() => stdout.emit('error', full)).toThrow(full);
  });

  it('uses the process unless it is given another', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    try {
      new ProcessTerminalComponent().printAside('aside');
      expect(write).toHaveBeenCalledWith('aside\n');
    } finally {
      write.mockRestore();
    }
  });
});
