/**
 * Logger — structured logging system for Game Hub.
 *
 * Features:
 * - 5 levels: DEBUG, INFO, WARN, ERROR, FATAL
 * - Module tagging via Logger.module(name)
 * - Timing with time() / timeEnd()
 * - Ring buffer (configurable, default 1000)
 * - Runtime level filtering
 * - Bootstrap integration (pulls entries from window.__LOG)
 * - Global console interception
 *
 * Usage:
 *   const log = Logger.module('Snake');
 *   log.info('game started');
 *   log.time('init');
 *   // ...
 *   log.timeEnd('init');
 */

import type { LogEntry, LogLevel } from './types.js';
import { LOG_LEVELS, LOG_LEVEL_MAP } from './types.js';

const DEFAULT_MAX_ENTRIES = 1000;
const BOOT_LOG_KEY = '__LOG';

export class Logger {
    private static instance: Logger;
    private entries: LogEntry[] = [];
    private maxEntries: number = DEFAULT_MAX_ENTRIES;
    private minLevel: number = LOG_LEVEL_MAP.DEBUG;
    private idCounter: number = 0;
    private timers: Map<string, number> = new Map();

    /** Last log time for duration calculation */
    private lastLogTime: number = 0;

    private constructor() {}

    /** Initialize Logger: pull bootstrap entries, set up console intercept */
    static init(options?: { maxEntries?: number; minLevel?: LogLevel }): void {
        const log = Logger.getInstance();
        if (options?.maxEntries) log.maxEntries = options.maxEntries;
        if (options?.minLevel) log.minLevel = LOG_LEVEL_MAP[options.minLevel] ?? 0;

        // Pull entries from bootstrap logger
        log._pullBootstrap();

        // Intercept console methods
        log._interceptConsole();

        log._log('INFO', 'Logger', 'Logger initialized', {
            maxEntries: log.maxEntries,
            minLevel: options?.minLevel ?? 'DEBUG',
            bootstrapEntries: log.entries.length,
        });
    }

    /** Get a named logger instance for a module */
    static module(name: string): LoggerInstance {
        return new LoggerInstance(name, Logger.getInstance());
    }

    /** Get all log entries */
    static getEntries(): LogEntry[] {
        return Logger.getInstance().entries;
    }

    /** Set minimum log level (filters out lower levels) */
    static setLevel(level: LogLevel): void {
        Logger.getInstance().minLevel = LOG_LEVEL_MAP[level] ?? 0;
    }

    /** Get current minimum log level */
    static getLevel(): LogLevel {
        const map = Logger.getInstance().minLevel;
        for (const lvl of LOG_LEVELS) {
            if (LOG_LEVEL_MAP[lvl] === map) return lvl;
        }
        return 'DEBUG';
    }

    /** Clear all entries */
    static clear(): void {
        Logger.getInstance().entries = [];
        Logger.getInstance().idCounter = 0;
        Logger.getInstance().lastLogTime = 0;
    }

    /** Export entries as JSON string */
    static export(): string {
        return JSON.stringify(Logger.getInstance().entries, null, 2);
    }

    /** Get error count (ERROR + FATAL) */
    static errorCount(): number {
        return Logger.getInstance().entries.filter(
            e => e.level === 'ERROR' || e.level === 'FATAL'
        ).length;
    }

    /** Get warning count */
    static warnCount(): number {
        return Logger.getInstance().entries.filter(e => e.level === 'WARN').length;
    }

    /** Get total entry count */
    static totalCount(): number {
        return Logger.getInstance().entries.length;
    }

    /** Internal: create a log entry */
    static _log(level: LogLevel, module: string, msg: string, data?: unknown): LogEntry | null {
        return Logger.getInstance()._log(level, module, msg, data);
    }

    /** Internal: start a timer */
    static _time(label: string): void {
        Logger.getInstance().timers.set(label, performance.now());
    }

    /** Internal: end a timer and return duration */
    static _timeEnd(label: string, module: string): number {
        const inst = Logger.getInstance();
        const start = inst.timers.get(label);
        if (start === undefined) return 0;
        const duration = performance.now() - start;
        inst.timers.delete(label);
        inst._log('INFO', module, `⏱ ${label}: ${duration.toFixed(1)}ms`, { durationMs: Math.round(duration) });
        return duration;
    }

    // ─── Private ────────────────────────────────────

    private static getInstance(): Logger {
        if (!Logger.instance) {
            Logger.instance = new Logger();
        }
        return Logger.instance;
    }

    private _log(level: LogLevel, module: string, msg: string, data?: unknown): LogEntry {
        if (LOG_LEVEL_MAP[level] < this.minLevel) {
            // Still return a dummy for API consistency, but don't store
            return { id: -1, time: 0, timestamp: 0, level, module, msg, data };
        }

        const now = performance.now();
        const duration = this.lastLogTime > 0 ? now - this.lastLogTime : undefined;
        this.lastLogTime = now;

        const entry: LogEntry = {
            id: this.idCounter++,
            time: now,
            timestamp: Date.now(),
            level,
            module,
            msg,
            data,
            duration,
        };

        this.entries.push(entry);

        // Trim ring buffer
        if (this.entries.length > this.maxEntries) {
            this.entries.splice(0, this.entries.length - this.maxEntries);
        }

        // Console output with style
        this._consoleOut(entry);

        return entry;
    }

    private _consoleOut(entry: LogEntry): void {
        const { level, module, msg, data, duration } = entry;
        const timeStr = `+${(entry.time - this.entries[0]?.time || 0).toFixed(1)}ms`;
        const durStr = duration !== undefined ? ` [+${duration.toFixed(1)}ms]` : '';
        const prefix = `%c[${level}]%c[${module}]%c${durStr} ${timeStr}`;

        switch (level) {
            case 'ERROR':
            case 'FATAL':
                console.error(prefix, _c('red'), _c('cyan'), _c('gray'), msg, data ?? '');
                break;
            case 'WARN':
                console.warn(prefix, _c('orange'), _c('cyan'), _c('gray'), msg, data ?? '');
                break;
            default:
                console.log(prefix, _c('green'), _c('cyan'), _c('gray'), msg, data ?? '');
                break;
        }
    }

    private _pullBootstrap(): void {
        const bootEntries = (window as any)[BOOT_LOG_KEY] as LogEntry[] | undefined;
        if (bootEntries && bootEntries.length > 0) {
            for (const entry of bootEntries) {
                if (entry.id >= this.idCounter) {
                    this.idCounter = entry.id + 1;
                }
                this.entries.push(entry);
            }
            // Trim if needed
            if (this.entries.length > this.maxEntries) {
                this.entries.splice(0, this.entries.length - this.maxEntries);
            }
            this.lastLogTime = this.entries[this.entries.length - 1]?.time ?? 0;
        }
    }

    private _interceptConsole(): void {
        // Console interception is handled by bootstrap logger
        // No additional wrapping needed here
    }
}

/** Named logger instance returned by Logger.module() */
export class LoggerInstance {
    private name: string;

    constructor(name: string, _logger: Logger) {
        this.name = name;
    }

    debug(msg: string, data?: unknown): this {
        Logger._log('DEBUG', this.name, msg, data);
        return this;
    }

    info(msg: string, data?: unknown): this {
        Logger._log('INFO', this.name, msg, data);
        return this;
    }

    warn(msg: string, data?: unknown): this {
        Logger._log('WARN', this.name, msg, data);
        return this;
    }

    error(msg: string, data?: unknown): this {
        Logger._log('ERROR', this.name, msg, data);
        return this;
    }

    fatal(msg: string, data?: unknown): this {
        Logger._log('FATAL', this.name, msg, data);
        return this;
    }

    /** Start a timer with the given label */
    time(label: string): this {
        Logger._time(`${this.name}:${label}`);
        return this;
    }

    /** End a timer and log the duration */
    timeEnd(label: string): this {
        Logger._timeEnd(`${this.name}:${label}`, this.name);
        return this;
    }
}

// ─── Color helpers ───────────────────────────────

function _c(color: string): string {
    const colors: Record<string, string> = {
        red: 'color:#ff4444;font-weight:bold',
        orange: 'color:#ffaa00;font-weight:bold',
        green: 'color:#44ff88;font-weight:bold',
        cyan: 'color:#44ddff;font-weight:bold',
        gray: 'color:#888',
    };
    return colors[color] || '';
}
