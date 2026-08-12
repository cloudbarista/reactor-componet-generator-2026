/** 프롬프트 최대 허용 길이. */
export const PROMPT_MAX_LENGTH = 500;

/** 프롬프트 길이가 허용 범위(PROMPT_MAX_LENGTH 이하) 안에 있는지 검증한다. */
export function isPromptWithinLimit(prompt: string): boolean {
  return prompt.length <= PROMPT_MAX_LENGTH;
}
