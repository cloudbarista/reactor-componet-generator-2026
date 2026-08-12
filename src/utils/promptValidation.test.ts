import { describe, it, expect } from 'vitest';
import { isPromptWithinLimit, PROMPT_MAX_LENGTH } from './promptValidation';

describe('isPromptWithinLimit', () => {
  it('500자 이하 프롬프트는 통과한다', () => {
    expect(isPromptWithinLimit('a'.repeat(PROMPT_MAX_LENGTH))).toBe(true);
  });

  it('500자를 초과하는 프롬프트는 거부한다', () => {
    expect(isPromptWithinLimit('a'.repeat(PROMPT_MAX_LENGTH + 1))).toBe(false);
  });
});
