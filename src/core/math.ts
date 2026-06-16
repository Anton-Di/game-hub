/** 2D vector */
export interface Vec2 {
    x: number;
    y: number;
}

/** Random integer in [min, max] inclusive */
export function randInt(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

/** Linear interpolation */
export function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

/** Clamp value between min and max */
export function clamp(value: number, min: number, max: number): number {
    return value < min ? min : value > max ? max : value;
}
