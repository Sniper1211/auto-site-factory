export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd?: number;
}

export interface LLMMetadata {
  projectId: string;
  jobId: string;
  agentName: string;
}

export interface GenerateObjectInput {
  model: string;
  system: string;
  prompt: string;
  /** The Zod schema the caller will validate the returned object with. */
  schema: unknown;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  metadata: LLMMetadata;
  /** Structured, already-normalized agent input. Real providers get it in the prompt too. */
  context?: Record<string, unknown>;
}

export interface GenerateObjectResult<T> {
  object: T;
  usage?: TokenUsage;
  requestId?: string;
}

export interface LLMProvider {
  name: string;
  defaultModel: string;
  generateObject<T>(input: GenerateObjectInput): Promise<GenerateObjectResult<T>>;
}

export class LLMProviderError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly retryAfterSeconds?: number;
  readonly retryable: boolean;
  constructor(
    code: string,
    message: string,
    opts: { status?: number; retryAfterSeconds?: number; retryable?: boolean } = {},
  ) {
    super(message);
    this.name = 'LLMProviderError';
    this.code = code;
    this.status = opts.status;
    this.retryAfterSeconds = opts.retryAfterSeconds;
    this.retryable = opts.retryable ?? true;
  }
}
