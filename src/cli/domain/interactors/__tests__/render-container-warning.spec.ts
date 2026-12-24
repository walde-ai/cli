import { describe, expect, it } from 'vitest';

import { renderContainerWarning } from '../render-container-warning';

describe('renderContainerWarning', () => {
  it('names what the sentence is about, and continues with it', () => {
    expect(renderContainerWarning('This account can run 6 vCPU at the same time and this project can use 16.')).toBe(
      'Containers: this account can run 6 vCPU at the same time and this project can use 16.',
    );
  });
});
