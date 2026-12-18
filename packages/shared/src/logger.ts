import { redactValue } from './redact';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export interface Logger {
  debug(message: string, extra?: Record<string, unknown>): void;
  info(message: string, extra?: Record<string, unknown>): void;
  warn(message: string, extra?: Record<string, unknown>): void;
  error(message: string, extra?: Record<string, unknown>): void;
  child(context: Record<string, unknown>): Logger;
}

export interface LoggerOptions {
  level?: LogLevel;
  sink?: (line: string) => void;
}

function envLevel(): LogLevel {
  const raw = (process.env.LOG_LEVEL ?? 'info').toLowerCase();
  if (raw === 'debug' || raw === 'warn' || raw === 'error') return raw;
  return 'info';
}

export function createLogger(context: Record<string, unknown> = {}, options: LoggerOptions = {}): Logger {
  const level = options.level ?? envLevel();
  const sink = options.sink ?? ((line: string) => process.stdout.write(`${line}\n`));

  function emit(lvl: LogLevel, message: string, extra?: Record<string, unknown>) {
    if (LEVEL_WEIGHT[lvl] < LEVEL_WEIGHT[level]) return;
    const payload = redactValue({
      ts: new Date().toISOString(),
      level: lvl,
      msg: message,
      ...context,
      ...(extra ?? {}),
    });
    sink(JSON.stringify(payload));
  }

  return {
    debug: (m, e) => emit('debug', m, e),
    info: (m, e) => emit('info', m, e),
    warn: (m, e) => emit('warn', m, e),
    error: (m, e) => emit('error', m, e),
    child: (ctx) => createLogger({ ...context, ...ctx }, options),
  };
}

export const logger = createLogger({ service: 'auto-site-factory' });
