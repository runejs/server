/**
 * Merge two values, the first taking priority: a field objectA sets to anything but undefined or null wins, so
 * `false` and `0` are values, not gaps; objectB fills in what objectA leaves out; nested objects merge the same
 * way; arrays are unioned. The item loader lays a preset under an item and a base item under its variations.
 * @param objectA The value whose fields win.
 * @param objectB The value that fills the gaps.
 */
export function deepMerge<T>(objectA: T, objectB: T): T {
    if (objectA === undefined || objectA === null) {
        return objectB;
    }
    if (objectB === undefined || objectB === null) {
        return objectA;
    }
    if (Array.isArray(objectA) || Array.isArray(objectB)) {
        const first: unknown[] = Array.isArray(objectA) ? objectA : [objectA];
        const second: unknown[] = Array.isArray(objectB) ? objectB : [objectB];
        return [...new Set([...first, ...second])] as T;
    }
    if (typeof objectA === 'object' && typeof objectB === 'object') {
        const merged: Record<string, unknown> = { ...(objectA as Record<string, unknown>) };
        for (const key of Object.keys(objectB as Record<string, unknown>)) {
            merged[key] = deepMerge(merged[key], (objectB as Record<string, unknown>)[key]);
        }
        return merged as T;
    }
    return objectA;
}
