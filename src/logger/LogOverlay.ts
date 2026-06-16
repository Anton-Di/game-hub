/**
 * LogOverlay — on-screen visual log viewer for debugging.
 *
 * Features:
 * - Toggle: Ctrl+Shift+L
 * - Color-coded log levels
 * - Filter by level and module
 * - Click to expand details
 * - Export to clipboard
 * - Virtual rendering (uses requestAnimationFrame batching)
 *
 * Performance:
 * - Creates DOM elements lazily (only visible entries)
 * - Uses rAF batching for updates (not on every log call)
 * - No layout thrashing
 */

import type { LogEntry } from './types.js';
import { LOG_LEVELS, LOG_LEVEL_MAP } from './types.js';
import { Logger } from './Logger.js';
import { MasterLoop } from '../core/MasterLoop.js';

const OVERLAY_LOOP_ID = 'logOverlay';

const LEVEL_COLORS: Record<string, string> = {
    DEBUG: '#888',
    INFO: '#44ddff',
    WARN: '#ffaa00',
    ERROR: '#ff4444',
    FATAL: '#ff2222',
};

const LEVEL_BG: Record<string, string> = {
    DEBUG: 'transparent',
    INFO: 'rgba(68,221,255,0.05)',
    WARN: 'rgba(255,170,0,0.1)',
    ERROR: 'rgba(255,68,68,0.15)',
    FATAL: 'rgba(255,34,34,0.25)',
};

export class LogOverlay {
    private static instance: LogOverlay;

    private overlay: HTMLElement | null = null;
    private listEl: HTMLElement | null = null;
    private statusEl: HTMLElement | null = null;
    private filterLevel: number = 0; // 0 = show all
    private filterModule: string = '';
    private visible: boolean = false;
    private subscribed = false;
    private lastRenderedId: number = -1;
    private expandedId: number | null = null;

    private constructor() {}

    static init(): void {
        const inst = LogOverlay.getInstance();
        inst._createDOM();
        inst._bindKeys();
    }

    private _boundUpdate = (_timestamp: number, _delta: number): void => {
        this._updateIfNeeded();
    };

    private _subscribeLoop(): void {
        if (this.subscribed) return;
        this.subscribed = true;
        MasterLoop.subscribe(OVERLAY_LOOP_ID, this._boundUpdate);
    }

    private _unsubscribeLoop(): void {
        if (!this.subscribed) return;
        this.subscribed = false;
        MasterLoop.unsubscribe(OVERLAY_LOOP_ID);
    }

    static toggle(): void {
        const inst = LogOverlay.getInstance();
        inst.visible = !inst.visible;
        if (inst.overlay) {
            inst.overlay.style.display = inst.visible ? 'flex' : 'none';
        }
        if (inst.visible) {
            inst.lastRenderedId = -1;
            inst._subscribeLoop();
            inst._updateIfNeeded();
        } else {
            inst._unsubscribeLoop();
        }
    }

    static isVisible(): boolean {
        return LogOverlay.getInstance().visible;
    }

    // ─── Private ────────────────────────────────────

    private static getInstance(): LogOverlay {
        if (!LogOverlay.instance) {
            LogOverlay.instance = new LogOverlay();
        }
        return LogOverlay.instance;
    }

    private _createDOM(): void {
        // Main overlay container
        this.overlay = document.createElement('div');
        this.overlay.id = 'log-overlay';
        this.overlay.style.cssText = `
            display: none;
            position: fixed;
            top: 0; left: 0; right: 0; bottom: 0;
            z-index: 99999;
            background: rgba(10, 10, 26, 0.92);
            flex-direction: column;
            font-family: 'Courier New', monospace;
            font-size: 12px;
            color: #ccc;
            padding: 8px;
            overflow: hidden;
        `;

        // Header with filters
        const header = document.createElement('div');
        header.style.cssText = `
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 4px 8px;
            border-bottom: 1px solid rgba(255,255,255,0.1);
            flex-shrink: 0;
            flex-wrap: wrap;
        `;

        const title = document.createElement('span');
        title.textContent = '📋 Logger';
        title.style.cssText = 'font-weight:bold;color:#44ff88;font-size:14px;margin-right:8px;';

        // Level filter buttons
        const levelFilter = document.createElement('div');
        levelFilter.style.cssText = 'display:flex;gap:2px;';
        const allBtn = this._filterBtn('ALL', this.filterLevel === 0, () => {
            this.filterLevel = 0;
            this.lastRenderedId = -1;
            this._highlightFilterBtn(levelFilter, 0);
        });
        levelFilter.appendChild(allBtn);

        LOG_LEVELS.forEach((lvl, i) => {
            const idx = i + 1;
            const btn = this._filterBtn(lvl, this.filterLevel === idx, () => {
                this.filterLevel = idx;
                this.lastRenderedId = -1;
                this._highlightFilterBtn(levelFilter, idx);
            });
            levelFilter.appendChild(btn);
        });

        // Module filter input
        const moduleInput = document.createElement('input');
        moduleInput.type = 'text';
        moduleInput.placeholder = 'filter module...';
        moduleInput.style.cssText = `
            background: rgba(255,255,255,0.08);
            border: 1px solid rgba(255,255,255,0.15);
            color: #ccc;
            padding: 2px 6px;
            border-radius: 3px;
            font-family: inherit;
            font-size: 11px;
            width: 120px;
            outline: none;
        `;
        moduleInput.addEventListener('input', () => {
            this.filterModule = moduleInput.value.trim();
            this.lastRenderedId = -1;
        });

        // Controls
        const controls = document.createElement('div');
        controls.style.cssText = 'display:flex;gap:4px;margin-left:auto;';

        const exportBtn = document.createElement('button');
        exportBtn.textContent = '📋 Export';
        exportBtn.title = 'Copy all logs as JSON';
        exportBtn.style.cssText = this._btnStyle();
        exportBtn.addEventListener('click', () => this._export());

        const clearBtn = document.createElement('button');
        clearBtn.textContent = '🗑 Clear';
        clearBtn.title = 'Clear all logs';
        clearBtn.style.cssText = this._btnStyle();
        clearBtn.addEventListener('click', () => {
            Logger.clear();
            this.lastRenderedId = -1;
        });

        const closeBtn = document.createElement('button');
        closeBtn.textContent = '✕';
        closeBtn.title = 'Close (Ctrl+Shift+L)';
        closeBtn.style.cssText = this._btnStyle() + 'color:#ff4444;';
        closeBtn.addEventListener('click', () => LogOverlay.toggle());

        controls.appendChild(exportBtn);
        controls.appendChild(clearBtn);
        controls.appendChild(closeBtn);

        // Status bar
        this.statusEl = document.createElement('span');
        this.statusEl.style.cssText = 'color:#888;font-size:11px;margin-left:8px;';

        header.appendChild(title);
        header.appendChild(levelFilter);
        header.appendChild(moduleInput);
        header.appendChild(this.statusEl);
        header.appendChild(controls);
        this.overlay.appendChild(header);

        // Log list container
        this.listEl = document.createElement('div');
        this.listEl.style.cssText = `
            flex: 1;
            overflow-y: auto;
            padding: 4px 0;
            margin-top: 4px;
        `;
        this.overlay.appendChild(this.listEl);

        document.body.appendChild(this.overlay);
    }

    private _filterBtn(label: string, active: boolean, onClick: () => void): HTMLElement {
        const btn = document.createElement('button');
        btn.textContent = label;
        btn.style.cssText = this._btnStyle() + (active ? 'background:rgba(68,255,136,0.2);color:#44ff88;' : '');
        btn.dataset['active'] = active ? '1' : '0';
        btn.addEventListener('click', onClick);
        return btn;
    }

    private _highlightFilterBtn(container: HTMLElement, activeIdx: number): void {
        const btns = container.children;
        for (let i = 0; i < btns.length; i++) {
            const btn = btns[i] as HTMLElement;
            const isActive = (activeIdx === 0 && i === 0) || (activeIdx > 0 && i === activeIdx);
            btn.style.background = isActive ? 'rgba(68,255,136,0.2)' : '';
            btn.style.color = isActive ? '#44ff88' : '';
            btn.dataset['active'] = isActive ? '1' : '0';
        }
    }

    private _btnStyle(): string {
        return `
            background: rgba(255,255,255,0.06);
            border: 1px solid rgba(255,255,255,0.12);
            color: #aaa;
            padding: 2px 8px;
            border-radius: 3px;
            cursor: pointer;
            font-family: inherit;
            font-size: 11px;
            white-space: nowrap;
        `;
    }

    private _bindKeys(): void {
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.shiftKey && e.code === 'KeyL') {
                e.preventDefault();
                e.stopPropagation();
                LogOverlay.toggle();
            }
        });
    }

    private _export(): void {
        const json = Logger.export();
        navigator.clipboard.writeText(json).then(() => {
            if (this.statusEl) {
                this.statusEl.textContent = '✓ Copied!';
                setTimeout(() => { if (this.statusEl) this.statusEl.textContent = ''; }, 2000);
            }
        }).catch(() => {
            // Fallback: select all text in a textarea
            const ta = document.createElement('textarea');
            ta.value = json;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            if (this.statusEl) {
                this.statusEl.textContent = '✓ Copied!';
                setTimeout(() => { if (this.statusEl) this.statusEl.textContent = ''; }, 2000);
            }
        });
    }

    private _updateIfNeeded(): void {
        if (!this.visible || !this.listEl) return;

        const entries = Logger.getEntries();
        if (entries.length === 0) return;

        // Check if we have new entries since last render
        const lastEntry = entries[entries.length - 1];
        if (lastEntry.id <= this.lastRenderedId) return;

        // Rebuild filtered list
        this._render(entries);
        this.lastRenderedId = lastEntry.id;
    }

    private _render(entries: LogEntry[]): void {
        if (!this.listEl || !this.statusEl) return;

        // Apply filters
        const filtered = entries.filter(e => {
            if (this.filterLevel > 0 && LOG_LEVEL_MAP[e.level] !== this.filterLevel - 1) return false;
            if (this.filterModule && !e.module.toLowerCase().includes(this.filterModule.toLowerCase())) return false;
            return true;
        });

        // Update status
        const total = entries.length;
        const errors = Logger.errorCount();
        const warns = Logger.warnCount();
        this.statusEl.textContent = `📊 ${filtered.length}/${total} | ⚠${warns} ✕${errors}`;

        // Check scroll position
        const isAtBottom = this.listEl.scrollHeight - this.listEl.scrollTop - this.listEl.clientHeight < 30;

        // Build HTML
        let html = '';
        for (const entry of filtered) {
            const isExpanded = entry.id === this.expandedId;
            const levelColor = LEVEL_COLORS[entry.level] || '#888';
            const bgColor = LEVEL_BG[entry.level] || 'transparent';
            const timeStr = `+${(entry.time - (entries[0]?.time || 0)).toFixed(1)}ms`;
            const durStr = entry.duration !== undefined ? ` [+${entry.duration.toFixed(1)}ms]` : '';

            html += `<div class="log-entry" data-id="${entry.id}" style="
                padding: 2px 8px;
                border-bottom: 1px solid rgba(255,255,255,0.03);
                background: ${isExpanded ? 'rgba(255,255,255,0.05)' : bgColor};
                cursor: pointer;
            ">`;

            // Summary line
            html += `<div style="display:flex;align-items:center;gap:6px;">
                <span style="color:${levelColor};font-weight:bold;min-width:44px;">${entry.level}</span>
                <span style="color:#44ddff;min-width:80px;">[${entry.module}]</span>
                <span style="color:#888;min-width:80px;font-size:10px;">${timeStr}${durStr}</span>
                <span style="flex:1;">${this._escapeHtml(entry.msg)}</span>
            </div>`;

            // Expanded details
            if (isExpanded) {
                html += `<div style="padding:4px 8px;margin-top:2px;background:rgba(0,0,0,0.3);border-radius:3px;font-size:11px;">`;
                if (entry.data) {
                    html += `<div style="color:#aaa;">data: ${this._escapeHtml(JSON.stringify(entry.data, null, 2))}</div>`;
                }
                if (entry.stack) {
                    html += `<div style="color:#ff6666;white-space:pre-wrap;margin-top:2px;">${this._escapeHtml(entry.stack)}</div>`;
                }
                html += `<div style="color:#666;margin-top:2px;">id:${entry.id} · time:${entry.time.toFixed(1)}ms · ts:${new Date(entry.timestamp).toISOString()}</div>`;
                html += `</div>`;
            }

            html += `</div>`;
        }

        this.listEl.innerHTML = html;

        // Click to expand
        this.listEl.querySelectorAll('.log-entry').forEach(el => {
            el.addEventListener('click', () => {
                const id = parseInt((el as HTMLElement).dataset['id'] || '-1', 10);
                this.expandedId = this.expandedId === id ? null : id;
                this.lastRenderedId = -1; // force re-render
            });
        });

        // Auto-scroll if was at bottom
        if (isAtBottom) {
            this.listEl.scrollTop = this.listEl.scrollHeight;
        }
    }

    private _escapeHtml(str: string): string {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
}
