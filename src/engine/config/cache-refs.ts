import { CACHE_KINDS, type KindRegistry } from '@engine/config/kind-registries';

/**
 * A config's reference to a model, a sequence or another cache kind, a sound effect among them (docs/MODS.md#config):
 * a number names one of the 435's, a key one
 * a mod brings (`gwd:general_graardor`), or a 435 one by its number (`rs:model/1234`). Content never spells the number
 * of a mod's: that is the registry's to give.
 */
export type CacheRef = number | string;

export type RefKind = 'models' | 'sequences' | 'varbits' | 'varps' | 'spotanims' | 'sounds';

/** The id a reference names, or an error saying why it names none; `where` says what names it. */
export type RefResolver = (kind: RefKind, ref: CacheRef, where: string) => number;

const singular = (kind: RefKind): string => kind.slice(0, -1);

const nativeNumber = (kind: RefKind, ref: number, where: string): number => {
    if (!Number.isInteger(ref) || ref < 0 || ref >= CACHE_KINDS[kind].native) {
        throw new Error(`${where} names ${singular(kind)} ${ref}, which the 435 cache does not have: name a mod's by its key.`);
    }
    return ref;
};

/** Numbers only: what a config resolves without the kinds' registries (a test, a tool). */
export const nativeRefsOnly: RefResolver = (kind, ref, where) => {
    if (typeof ref === 'string') {
        throw new Error(`${where} names ${ref}, a key, where only the 435's ${kind} can be named.`);
    }
    return nativeNumber(kind, ref, where);
};

/**
 * Numbers and keys, keys through the kinds' registries (which number every mod's raw files at boot). A kind with Jagex's
 * names for the 435's own (sounds: sound-names.ts) also takes `rs:<kind>/<name>`: `rs:sound/goblin_attack` is 469.
 */
export const kindRefResolver =
    (
        registries: Record<RefKind, KindRegistry>,
        nativeNames: Partial<Record<RefKind, { idOf(name: string): number | undefined }>> = {},
    ): RefResolver =>
    (kind, ref, where) => {
        if (typeof ref === 'number') {
            return nativeNumber(kind, ref, where);
        }
        const named = ref.startsWith(CACHE_KINDS[kind].prefix) ? ref.slice(CACHE_KINDS[kind].prefix.length) : undefined;
        if (named !== undefined && !/^\d+$/.test(named)) {
            const id = nativeNames[kind]?.idOf(named);
            if (id === undefined) {
                throw new Error(
                    `${where} names ${ref}, but no 435 ${singular(kind)} is called ${named}${nativeNames[kind] ? '' : ' (that kind has no names)'}.`,
                );
            }
            return id;
        }
        const id = registries[kind].resolve(ref);
        if (id === undefined || Number.isNaN(id) || (ref.startsWith(CACHE_KINDS[kind].prefix) && id >= CACHE_KINDS[kind].native)) {
            throw new Error(`${where} names ${ref}, which is no ${singular(kind)}: neither the 435's nor one a mod's cache brings.`);
        }
        return id;
    };

/** The keys among a config's references, for the namespace check: a number or a 435 one is everyone's to name. */
export const refKeys = (refs: (CacheRef | undefined)[]): string[] =>
    refs.filter((ref): ref is string => typeof ref === 'string' && !ref.startsWith('rs:'));
