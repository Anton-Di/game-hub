/**
 * Logger — shared types for the logging system.
 */

export const LOG_LEVELS = ['DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL'] as const;
export type LogLevel = typeof LOG_LEVELS[number];

export const LOG_LEVEL_MAP: Record<LogLevel, number> = {
    DEBUG: 0,
    INFO: 1,
    WARN: 2,
    ERROR: 3,
    FATAL: 4,
};

export interface LogEntry {
    id: number;
    time: number;           // performance.now()
    timestamp: number;      // Date.now()
    level: LogLevel;
    module: string;
    msg: string;
    data?: unknown;
    stack?: string;
    duration?: number;      // ms since last entry in same module group
}

/** Bootstrap logger interface (window.__BOOT_LOG) */
export interface BootLogger {
    log(level: LogLevel, module: string, msg: string, data?: unknown): void;
    getEntries(): LogEntry[];
    setLevel(level: LogLevel): void;
    onError(msg: string | Event, url?: string, line?: number, col?: number, err?: Error): void;
    onUnhandledRejection(e: PromiseRejectionEvent): void;
}
