/**
 * Storage — safe localStorage wrapper with key prefixing.
 */
export class Storage {
    private prefix: string;

    constructor(prefix: string = 'gh_') {
        this.prefix = prefix;
    }

    private _key(key: string): string {
        return this.prefix + key;
    }

    getInt(key: string, fallback: number = 0): number {
        try {
            const val = localStorage.getItem(this._key(key));
            return val !== null ? parseInt(val) || fallback : fallback;
        } catch {
            return fallback;
        }
    }

    set(key: string, value: string | number): void {
        try {
            localStorage.setItem(this._key(key), String(value));
        } catch { /* Storage full or unavailable */ }
    }

    get(key: string, fallback: string = ''): string {
        try {
            return localStorage.getItem(this._key(key)) ?? fallback;
        } catch {
            return fallback;
        }
    }

    remove(key: string): void {
        try {
            localStorage.removeItem(this._key(key));
        } catch { /* ignore */ }
    }
}
