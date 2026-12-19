import { createHash } from 'crypto';
import { isDeepStrictEqual } from 'util';
import { type ItemConfig, decodeItemFile } from '@engine/cache/item-codec';
import { Js5Store } from '@engine/cache/js5';
import { decodeLocs } from '@engine/cache/locs-codec';
import { modelProblem } from '@engine/cache/model-check';
import { type NpcDefinition, decodeNpcFile } from '@engine/cache/npc-codec';
import { type ObjectDefinition, decodeObjectFile } from '@engine/cache/object-codec';
import { frameFramemap } from '@engine/cache/rewriters';
import { type SequenceDefinition, decodeSequenceFile, encodeSequenceFile } from '@engine/cache/sequence-codec';
import { soundFileProblem } from '@engine/cache/sound-codec';
import { type SpotAnimDefinition, decodeSpotAnimFile } from '@engine/cache/spotanim-codec';
import { decodeVarbitFile } from '@engine/cache/var-codec';
import { cacheBlockFromDefinition } from '@engine/config/item-cache-config';
import { npcBlockFromDefinition } from '@engine/config/npc-cache-config';
import { NATIVE_OBJECT_PREFIX, objectBlockFromDefinition } from '@engine/config/object-cache-config';
import { floorIds } from './floors';
import { DROPPED_MEANING, type DefinitionKind, translateDefinition, translateSpotAnim } from './osrs26';
import { ARCHIVE, CONFIG, type SourceCache } from './source';

// The synths (sound effects): one per group, in the 435 and the OSRS caches alike
const SYNTHS = 4;
const digest = (data: Buffer): string => createHash('sha256').update(data).digest('hex');

/**
 * The file a mod's sequence is written as: the source's own bytes, unless the frame-sound check changed it, then its
 * checked definition re-encoded. Re-encoding is allowed only where it is lossless: the source's definition, encoded
 * and read back, must be the definition it was, or the import stops. Bytes are not compared: OSRS writes the opcodes
 * in another order (5, 4, 3, 1, 13) than ours (1, 3, 4, 5, 13), the same content. An opcode the codec lacks cannot pass
 * either way: the decoder refuses it.
 */
export const sequenceFileFor = (id: number, raw: Buffer, checked: SequenceDefinition, changed: boolean): Buffer => {
    if (!changed) {
        return raw;
    }
    const original = decodeSequenceFile(id, raw, 'newer');
    if (!isDeepStrictEqual(decodeSequenceFile(id, encodeSequenceFile(original, 'newer'), 'newer'), original)) {
        throw new Error(`Sequence ${id} cannot be re-encoded without loss, so its checked frame sounds cannot be written.`);
    }
    return encodeSequenceFile(checked, 'newer');
};

/**
 * A sequence's frame sounds, each checked against our synths by `ourSynthFor` (our id for the source's synth when ours
 * is the same sound, null when none of ours is, undefined when the source has no such synth): kept, moved to our id,
 * kept at the source's id for the mod to bring (`imported`), or dropped (0, no sound on that frame). The synth's id is
 * the high sixteen bits, how it plays (loops, distance) the low eight, which are kept.
 */
export const checkedFrameSounds = (
    frameSounds: number[],
    ourSynthFor: (sourceId: number) => number | null | undefined,
): { sounds: number[]; removed: number[]; moved: [number, number][]; imported: number[] } => {
    const removed: number[] = [];
    const moved: [number, number][] = [];
    const imported: number[] = [];
    const sounds = frameSounds.map(sound => {
        if (sound === 0) return 0;
        const sourceId = sound >>> 8;
        const ourId = ourSynthFor(sourceId);
        if (ourId === undefined) {
            removed.push(sourceId);
            return 0;
        }
        if (ourId === null) {
            if (!imported.includes(sourceId)) imported.push(sourceId);
            return sound;
        }
        if (ourId !== sourceId) moved.push([sourceId, ourId]);
        return (ourId << 8) | (sound & 0xff);
    });
    return { sounds, removed, moved, imported };
};

/** What a mod imports from: map squares, NPC, object and item ids, in the source's numbers. */
export interface Selection {
    squares?: string[];
    npcs?: number[];
    objects?: number[];
    items?: number[];
    /**
     * Sequences no definition names (an NPC's attack, block and death are combat config, not cache), each with the
     * slug its key gets: `{ "general_graardor_attack": 7018 }`.
     */
    sequences?: Record<string, number>;
    /** Spot anims (graphics) no definition names, a fighter's projectile or impact, each with its key's slug. */
    spotanims?: Record<string, number>;
    /** Sound effects no definition names, a fighter's swing or death as captured, each with its key's slug. */
    sounds?: Record<string, number>;
}

export type ImportKind =
    | 'npcs'
    | 'objects'
    | 'items'
    | 'models'
    | 'sequences'
    | 'frames'
    | 'framemaps'
    | 'varbits'
    | 'varps'
    | 'spotanims'
    | 'sounds';

/** The kinds in the order they are named and written. */
export const IMPORT_KINDS: ImportKind[] = [
    'npcs',
    'objects',
    'items',
    'spotanims',
    'models',
    'sequences',
    'frames',
    'framemaps',
    'varbits',
    'varps',
    'sounds',
];

/** One thing the closure reached that is not ours: its source number, its key's slug, and what made it. */
export interface Imported {
    source: number;
    slug: string;
}

/** A reference the closure followed to something the 435 has the same of: it stays ours. */
export interface SharedReference {
    kind: ImportKind;
    source: number;
    from: string;
}

export interface ImportResult {
    namespace: string;
    /** Imported things by kind, in their naming order. */
    things: Record<ImportKind, Imported[]>;
    /** The things the closure reached that are the 435's own, by kind: they stay ours, named `rs:…`. */
    shared: Record<ImportKind, number[]>;
    squares: Map<string, { map: Buffer; locs: Buffer }>;
    /** The files a mod folder holds, relative to it, and their bytes: exactly what is written. */
    files: Map<string, Buffer>;
    /** Opcodes the 435 lacks, dropped from each definition, by key. */
    dropped: Record<string, { opcode: number; meaning: string }[]>;
    /**
     * Frame sounds an imported sequence carried whose synth the source lacks, dropped, as the source's ids, by key. One
     * no 435 synth is the same sound as (by their bytes) is imported as the mod's own sound instead: a frame sound is
     * never played by an id that means another sound in our cache.
     */
    droppedFrameSounds: Record<string, number[]>;
    /** Frame sounds whose synth our cache has under another id, moved to it: source id to ours, by key. */
    remappedFrameSounds: Record<string, [number, number][]>;
    /** What the mod must require of a server (mod.json `requires`): the newer sequence format for frame sounds. */
    requires: { sequence_format?: 'newer' };
}

const singular: Record<ImportKind, string> = {
    npcs: 'npc',
    objects: 'object',
    items: 'item',
    models: 'model',
    sequences: 'sequence',
    frames: 'frames',
    framemaps: 'framemap',
    varbits: 'varbit',
    varps: 'varp',
    spotanims: 'spot anim',
    sounds: 'sound',
};

const definitionKind: Partial<Record<ImportKind, DefinitionKind>> = { npcs: 'npc', objects: 'object', items: 'item' };
const configGroup: Partial<Record<ImportKind, number>> = { npcs: CONFIG.npcs, objects: CONFIG.objects, items: CONFIG.items };

/** A name as a key's slug: lower case, words joined by underscores, nothing else. */
export const slugOf = (name: string | null | undefined): string | null => {
    const slug = (name ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    return slug && slug !== 'null' ? slug : null;
};

/**
 * Imports `selection` from `source` as `namespace`'s (docs/MODS.md#the-importer). The closure follows every
 * reference from the roots; a thing the 435 (`ours`) has the same of at the same number stays ours. Everything else
 * is named from the source (or from its first user and role) and written as the mod's files, in an order fixed by the
 * selection, so the same source and selection always write the same bytes.
 */
export const importSelection = (
    source: SourceCache,
    ours: Js5Store,
    namespace: string,
    selection: Selection,
    /** Our NPCs' and items' keys by id (their registries), for a transform or stack variant naming one of ours. */
    nativeKey: { npcs: (id: number) => string | undefined; items: (id: number) => string | undefined },
    /**
     * The previous import's slugs by kind and source number (its imported.json): a thing imported again keeps its key,
     * however the closure reaches it now (docs/MODS.md#the-importer).
     */
    previous: Partial<Record<ImportKind, Map<number, string>>> = {},
): ImportResult => {
    const imported = Object.fromEntries(IMPORT_KINDS.map(kind => [kind, new Map<number, string>()])) as Record<
        ImportKind,
        Map<number, string>
    >;
    const shared = Object.fromEntries(IMPORT_KINDS.map(kind => [kind, new Set<number>()])) as Record<ImportKind, Set<number>>;
    const usedSlugs = Object.fromEntries(IMPORT_KINDS.map(kind => [kind, new Set<string>()])) as Record<ImportKind, Set<string>>;
    const dropped: ImportResult['dropped'] = {};
    const droppedFrameSounds: ImportResult['droppedFrameSounds'] = {};
    const remappedFrameSounds: ImportResult['remappedFrameSounds'] = {};
    // Our synths by their bytes' hash, read once: a source synth matches ours only where the bytes are the same
    let ourSynths: Map<string, number> | null = null;
    const ourSynthFor = (sourceId: number): number | null | undefined => {
        const file = source.single(SYNTHS, sourceId);
        if (!file) return undefined;
        ourSynths ??= new Map(
            [...ours.referenceTable(SYNTHS).groups.keys()].flatMap(id => {
                const ourFile = ours.groupFiles(SYNTHS, id).get(0);
                return ourFile ? [[digest(ourFile), id] as [string, number]] : [];
            }),
        );
        const wanted = digest(file);
        // Its own id where ours there is the same sound, else whichever of ours is
        const same = ours.referenceTable(SYNTHS).groups.has(sourceId) ? ours.groupFiles(SYNTHS, sourceId).get(0) : undefined;
        if (same && digest(same) === wanted) return sourceId;
        return ourSynths.get(wanted) ?? null;
    };
    const checkFrameSounds = (sequence: SequenceDefinition): { removed: number[]; moved: [number, number][]; imported: number[] } => {
        if (!sequence.frameSounds) return { removed: [], moved: [], imported: [] };
        const checked = checkedFrameSounds(sequence.frameSounds, ourSynthFor);
        sequence.frameSounds = checked.sounds;
        return checked;
    };
    const frameSoundsOf = new Map<number, { removed: number[]; moved: [number, number][]; imported: number[] }>();
    const definitions = {
        npcs: new Map<number, NpcDefinition>(),
        objects: new Map<number, ObjectDefinition>(),
        items: new Map<number, ItemConfig>(),
        sequences: new Map<number, SequenceDefinition>(),
        spotanims: new Map<number, SpotAnimDefinition>(),
    };
    const ourConfig = (group: number) => ours.groupFiles(ARCHIVE.config, group);
    const ourFiles = {
        npcs: ourConfig(CONFIG.npcs),
        objects: ourConfig(CONFIG.objects),
        items: ourConfig(CONFIG.items),
        sequences: ourConfig(CONFIG.sequences),
        spotanims: ourConfig(CONFIG.spotanims),
    };

    const uniqueSlug = (kind: ImportKind, wanted: string): string => {
        let slug = wanted;
        for (let n = 2; usedSlugs[kind].has(slug); n++) {
            slug = `${wanted}_${n}`;
        }
        usedSlugs[kind].add(slug);
        return slug;
    };

    const decodeDefinition = (kind: 'npcs' | 'objects' | 'items', id: number) => {
        const data = source.config(configGroup[kind]!).get(id);
        if (!data) {
            throw new Error(`The source has no ${singular[kind]} ${id}.`);
        }
        const { file, dropped: opcodes } = translateDefinition(definitionKind[kind]!, id, data);
        const decode = { npcs: decodeNpcFile, objects: decodeObjectFile, items: decodeItemFile }[kind];
        return { definition: decode(id, file), opcodes };
    };

    const sameAsOurs = (kind: ImportKind, id: number, definition?: unknown): boolean => {
        switch (kind) {
            case 'npcs':
            case 'objects':
            case 'items': {
                const file = ourFiles[kind].get(id);
                const decode = { npcs: decodeNpcFile, objects: decodeObjectFile, items: decodeItemFile }[kind];
                return file !== undefined && isDeepStrictEqual(decode(id, file), definition);
            }
            case 'spotanims': {
                const file = ourFiles.spotanims.get(id);
                return file !== undefined && isDeepStrictEqual(decodeSpotAnimFile(id, file), definition);
            }
            case 'sequences': {
                const file = ourFiles.sequences.get(id);
                return file !== undefined && isDeepStrictEqual(decodeSequenceFile(id, file, '435'), definition);
            }
            case 'sounds': {
                const mine = ours.referenceTable(SYNTHS).groups.has(id) ? ours.groupFiles(SYNTHS, id).get(0) : undefined;
                return mine !== undefined && mine.equals(source.single(SYNTHS, id)!);
            }
            case 'models':
            case 'framemaps': {
                const archive = kind === 'models' ? ARCHIVE.models : ARCHIVE.framemaps;
                const mine = ours.referenceTable(archive).groups.has(id) ? ours.groupFiles(archive, id).get(0) : undefined;
                return mine !== undefined && mine.equals(source.single(archive, id)!);
            }
            case 'frames': {
                if (!ours.referenceTable(ARCHIVE.frames).groups.has(id)) {
                    return false;
                }
                const mine = ours.groupFiles(ARCHIVE.frames, id);
                const theirs = source.store.groupFiles(ARCHIVE.frames, id);
                return mine.size === theirs.size && [...theirs].every(([file, bytes]) => mine.get(file)?.equals(bytes));
            }
            default:
                // Varbits and varps are always the mod's own: sharing a player variable with the game's content would
                // let one drive the other.
                return false;
        }
    };

    /** Follows one reference: the thing is ours or imported (named on the way), and what it refers to is queued. */
    const queue: (() => void)[] = [];
    const reach = (kind: ImportKind, id: number, wanted: () => string): void => {
        if (id < 0 || imported[kind].has(id) || shared[kind].has(id)) {
            return;
        }
        let definition: unknown;
        let opcodes: number[] = [];
        if (kind === 'npcs' || kind === 'objects' || kind === 'items') {
            ({ definition, opcodes } = decodeDefinition(kind, id));
            if (kind === 'items' && (definition as ItemConfig).bankNoteTemplate !== undefined) {
                throw new Error(`Item ${id} is a bank note: import the item it notes, which brings its noted form.`);
            }
        } else if (kind === 'sequences') {
            const file = source.config(CONFIG.sequences).get(id);
            if (!file) {
                throw new Error(`The source has no sequence ${id}.`);
            }
            definition = decodeSequenceFile(id, file, 'newer');
            frameSoundsOf.set(id, checkFrameSounds(definition as SequenceDefinition));
        } else if (kind === 'spotanims') {
            const file = source.config(CONFIG.spotanims).get(id);
            if (!file) {
                throw new Error(`The source has no spot anim ${id}.`);
            }
            definition = decodeSpotAnimFile(id, translateSpotAnim(id, file));
        } else if (kind === 'sounds') {
            const file = source.single(SYNTHS, id);
            if (!file) {
                throw new Error(`The source has no sound ${id}.`);
            }
            const problem = soundFileProblem(file);
            if (problem) {
                throw new Error(`Sound ${id} cannot be imported: the 435 client cannot read it (${problem}).`);
            }
        } else if (kind === 'models' || kind === 'framemaps') {
            const file = source.single(kind === 'models' ? ARCHIVE.models : ARCHIVE.framemaps, id);
            if (!file) {
                throw new Error(`The source has no ${singular[kind]} ${id}.`);
            }
            const problem = kind === 'models' ? modelProblem(file) : null;
            if (problem) {
                throw new Error(`Model ${id} cannot be imported: ${problem}.`);
            }
        }
        if (sameAsOurs(kind, id, definition)) {
            shared[kind].add(id);
            return;
        }
        const before = previous[kind]?.get(id);
        // The name it had in the last import, if no other number has taken it since
        const kept = before !== undefined && !usedSlugs[kind].has(before);
        if (kept) {
            usedSlugs[kind].add(before);
        }
        const slug = kept ? before : uniqueSlug(kind, wanted());
        imported[kind].set(id, slug);
        if (opcodes.length) {
            dropped[`${kind}:${slug}`] = opcodes.map(opcode => ({ opcode, meaning: DROPPED_MEANING[definitionKind[kind]!][opcode] }));
        }
        const sounds = kind === 'sequences' ? frameSoundsOf.get(id) : undefined;
        if (sounds?.removed.length) droppedFrameSounds[`${kind}:${slug}`] = sounds.removed;
        if (sounds?.moved.length) remappedFrameSounds[`${kind}:${slug}`] = sounds.moved;
        if (kind === 'npcs' || kind === 'objects' || kind === 'items' || kind === 'sequences' || kind === 'spotanims') {
            definitions[kind].set(id, definition as never);
        }
        queue.push(() => follow(kind, id, slug, definition));
    };

    const follow = (kind: ImportKind, id: number, slug: string, definition: unknown): void => {
        const models = (list: number[] | undefined) =>
            (list ?? []).filter(model => model >= 0).forEach(model => reach('models', model, () => slug));
        const sequence = (seq: number | undefined, role: string) =>
            seq !== undefined && seq !== 65535 && reach('sequences', seq, () => `${slug}_${role}`);
        const vars = (transforms: { varbit: number; varp: number } | undefined) => {
            if (transforms && transforms.varbit !== -1) reach('varbits', transforms.varbit, () => slug);
            if (transforms && transforms.varp !== -1) reach('varps', transforms.varp, () => slug);
        };
        if (kind === 'npcs') {
            const npc = definition as NpcDefinition;
            models(npc.models);
            models(npc.headModels);
            sequence(npc.standAnimation, 'stand');
            sequence(npc.walkAnimation, 'walk');
            sequence(npc.turnLeftAnimation, 'turn_left');
            sequence(npc.turnRightAnimation, 'turn_right');
            sequence(npc.turnAroundAnimation, 'turn_around');
            sequence(npc.turnRightQuarterAnimation, 'turn_right_quarter');
            sequence(npc.turnLeftQuarterAnimation, 'turn_left_quarter');
            vars(npc.transforms);
            for (const child of npc.transforms?.children ?? []) {
                if (child !== -1) reach('npcs', child, () => npcSlug(child));
            }
        } else if (kind === 'objects') {
            const object = definition as ObjectDefinition;
            models([...(object.typedModels ?? []).map(([model]) => model), ...(object.models ?? [])]);
            sequence(object.animation, 'idle');
            vars(object.transforms);
            for (const child of object.transforms?.children ?? []) {
                if (child !== -1) reach('objects', child, () => objectSlug(child));
            }
        } else if (kind === 'items') {
            const item = definition as ItemConfig;
            models([
                item.model2d.widgetModel ?? -1,
                ...item.model3d.maleModels,
                ...item.model3d.femaleModels,
                ...item.model3d.maleHeadModels,
                ...item.model3d.femaleHeadModels,
            ]);
            for (const stack of item.stackableIds ?? []) {
                reach('items', stack, () => itemSlug(stack));
            }
        } else if (kind === 'sequences') {
            const seq = definition as SequenceDefinition;
            const groups = [...(seq.frames ?? []).map(({ frame }) => frame), ...(seq.secondaryFrames ?? [])].map(frame =>
                Math.floor(frame / 65536),
            );
            for (const group of [...new Set(groups)]) {
                reach('frames', group, () => slug);
            }
            for (const sound of frameSoundsOf.get(id)?.imported ?? []) {
                reach('sounds', sound, () => slug);
            }
        } else if (kind === 'frames') {
            const framemaps = [...source.store.groupFiles(ARCHIVE.frames, id).values()].map(frameFramemap);
            for (const framemap of [...new Set(framemaps)]) {
                reach('framemaps', framemap, () => slug);
            }
        } else if (kind === 'spotanims') {
            const spot = definition as SpotAnimDefinition;
            if (spot.model !== undefined) reach('models', spot.model, () => slug);
            if (spot.sequence !== undefined) reach('sequences', spot.sequence, () => slug);
        } else if (kind === 'varbits') {
            const varbit = decodeVarbitFile(id, source.config(CONFIG.varbits).get(id)!);
            reach('varps', varbit.varp, () => slug);
        }
    };

    const namedSlug = (kind: 'npcs' | 'objects' | 'items', id: number): string =>
        slugOf((decodeDefinition(kind, id).definition as { name?: string | null }).name) ?? `${singular[kind]}_${id}`;
    const npcSlug = (id: number) => namedSlug('npcs', id);
    const objectSlug = (id: number) => namedSlug('objects', id);
    const itemSlug = (id: number) => namedSlug('items', id);

    // The selection's sounds first, so the names it gives them win over a frame sound's sequence's
    for (const [slug, sound] of Object.entries(selection.sounds ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
        reach('sounds', sound, () => slug);
        const named = imported.sounds.get(sound);
        if (named !== undefined && named !== slug) {
            throw new Error(`The selection names sound ${sound} ${slug}, but it is already ${namespace}:${named}.`);
        }
    }
    // The roots, in a fixed order: squares by name, then NPCs, objects and items by number
    const squares = new Map<string, { map: Buffer; locs: Buffer }>();
    for (const square of [...(selection.squares ?? [])].sort()) {
        const files = source.square(square);
        if (!files) {
            throw new Error(`The source has no map square ${square}.`);
        }
        checkFloors(source, ours, square, files.map);
        squares.set(square, files);
        const placed = [...new Set(decodeLocs(files.locs).map(loc => loc.objectId))];
        for (const object of placed) {
            reach('objects', object, () => objectSlug(object));
        }
    }
    for (const npc of [...(selection.npcs ?? [])].sort((a, b) => a - b)) reach('npcs', npc, () => npcSlug(npc));
    for (const object of [...(selection.objects ?? [])].sort((a, b) => a - b)) reach('objects', object, () => objectSlug(object));
    for (const item of [...(selection.items ?? [])].sort((a, b) => a - b)) reach('items', item, () => itemSlug(item));
    for (const [slug, spot] of Object.entries(selection.spotanims ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
        reach('spotanims', spot, () => slug);
        const named = imported.spotanims.get(spot);
        if (named !== undefined && named !== slug) {
            throw new Error(`The selection names spot anim ${spot} ${slug}, but it is already ${namespace}:${named}.`);
        }
    }
    for (const [slug, sequence] of Object.entries(selection.sequences ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
        // One the 435 has the same of stays ours (content names it by number); one already imported keeps its key
        if (imported.sequences.has(sequence) && imported.sequences.get(sequence) !== slug) {
            throw new Error(
                `The selection names sequence ${sequence} ${slug}, but it is already ${namespace}:${imported.sequences.get(sequence)}.`,
            );
        }
        reach('sequences', sequence, () => slug);
        // A previous import may have named it already: its key stays, and the selection must say the same
        const named = imported.sequences.get(sequence);
        if (named !== undefined && named !== slug) {
            throw new Error(`The selection names sequence ${sequence} ${slug}, but it is already ${namespace}:${named}.`);
        }
    }
    // Breadth first, so a thing is named after the first thing that reached it
    while (queue.length) {
        queue.shift()!();
    }

    const result: ImportResult = {
        namespace,
        things: Object.fromEntries(
            IMPORT_KINDS.map(kind => [kind, [...imported[kind]].map(([source, slug]) => ({ source, slug }))]),
        ) as Record<ImportKind, Imported[]>,
        shared: Object.fromEntries(IMPORT_KINDS.map(kind => [kind, [...shared[kind]].sort((a, b) => a - b)])) as Record<
            ImportKind,
            number[]
        >,
        squares,
        files: new Map(),
        dropped,
        droppedFrameSounds,
        remappedFrameSounds,
        // A mod's sequences go only into group 64, which only a server with the newer sequence format serves
        requires: definitions.sequences.size ? { sequence_format: 'newer' } : {},
    };
    writeFiles(result, source, definitions, imported, nativeKey);
    return result;
};

/** A map square's floors must be ours: floors are not a kind a mod brings, so a differing one refuses the import. */
const checkFloors = (source: SourceCache, ours: Js5Store, square: string, map: Buffer): void => {
    const { underlays, overlays } = floorIds(map);
    for (const [group, ids, what] of [
        [1, underlays, 'underlay'],
        [4, overlays, 'overlay'],
    ] as const) {
        const theirs = source.config(group);
        const mine = ours.groupFiles(ARCHIVE.config, group);
        for (const id of ids) {
            // A square stores a floor as its id plus one; 0 is none
            const file = theirs.get(id - 1);
            if (!file || !mine.get(id - 1)?.equals(file)) {
                throw new Error(`Map square ${square} uses ${what} ${id - 1}, which differs from ours: floors cannot be imported yet.`);
            }
        }
    }
};

/** JSON as the importer writes it, one way only: four spaces, keys in the order given, a closing newline. */
export const importJson = (value: unknown): Buffer => Buffer.from(`${JSON.stringify(value, null, 4)}\n`);

const writeFiles = (
    result: ImportResult,
    source: SourceCache,
    definitions: {
        npcs: Map<number, NpcDefinition>;
        objects: Map<number, ObjectDefinition>;
        items: Map<number, ItemConfig>;
        sequences: Map<number, SequenceDefinition>;
    },
    imported: Record<ImportKind, Map<number, string>>,
    nativeKey: { npcs: (id: number) => string | undefined; items: (id: number) => string | undefined },
): void => {
    const { namespace, files } = result;
    const key = (kind: ImportKind, id: number): string | undefined => {
        const slug = imported[kind].get(id);
        return slug ? `${namespace}:${slug}` : undefined;
    };
    /** A model or sequence reference: the mod's key, or the 435's number. */
    const ref = (kind: ImportKind, id: number) => key(kind, id) ?? id;
    const refList = (kind: ImportKind, ids: number[] | undefined) => ids?.map(id => (id === -1 ? -1 : ref(kind, id)));

    const npcs: Record<string, unknown> = {};
    for (const [id, npc] of definitions.npcs) {
        const block = npcBlockFromDefinition(npc, child => key('npcs', child) ?? nativeKey.npcs(child));
        if (block.models) block.models = refList('models', npc.models) as never;
        if (block.head_models) block.head_models = refList('models', npc.headModels) as never;
        if (block.animations) {
            block.animations = Object.fromEntries(
                Object.entries(block.animations).map(([slot, seq]) => [slot, ref('sequences', seq as number)]),
            ) as never;
        }
        if (block.transforms) {
            block.transforms.varbit = npc.transforms!.varbit === -1 ? null : ref('varbits', npc.transforms!.varbit);
            block.transforms.varp = npc.transforms!.varp === -1 ? null : ref('varps', npc.transforms!.varp);
        }
        npcs[key('npcs', id)!] = { cache: block };
    }
    const objects: Record<string, unknown> = {};
    for (const [id, object] of definitions.objects) {
        const block = objectBlockFromDefinition(object, child => key('objects', child) ?? `${NATIVE_OBJECT_PREFIX}${child}`);
        if (block.models) block.models = refList('models', object.models) as never;
        if (block.typed_models) block.typed_models = object.typedModels!.map(([model, type]) => [ref('models', model), type]) as never;
        if (block.animation !== undefined && block.animation !== 65535) block.animation = ref('sequences', object.animation!);
        if (block.transforms) {
            block.transforms.varbit = object.transforms!.varbit === -1 ? null : ref('varbits', object.transforms!.varbit);
            block.transforms.varp = object.transforms!.varp === -1 ? null : ref('varps', object.transforms!.varp);
        }
        objects[key('objects', id)!] = { cache: block };
    }
    const items: Record<string, unknown> = {};
    for (const [id, item] of definitions.items) {
        const noted = item.bankNoteId !== undefined && item.bankNoteTemplate === undefined;
        const block = cacheBlockFromDefinition(
            item,
            stack => {
                const stackKey = key('items', stack) ?? nativeKey.items(stack);
                if (!stackKey) {
                    throw new Error(`${namespace}:${imported.items.get(id)} stacks into item ${stack}, which has no key`);
                }
                return stackKey;
            },
            noted,
        );
        if (block.model?.inventory !== undefined) block.model.inventory = ref('models', item.model2d.widgetModel!);
        if (block.wear) {
            const wear = block.wear as Record<string, unknown>;
            for (const [field, models] of [
                ['male', item.model3d.maleModels],
                ['female', item.model3d.femaleModels],
                ['male_head', item.model3d.maleHeadModels],
                ['female_head', item.model3d.femaleHeadModels],
            ] as const) {
                if (wear[field]) wear[field] = refList('models', [...models]);
            }
        }
        items[key('items', id)!] = { cache: block };
    }
    if (Object.keys(npcs).length) files.set('config/npcs/imported.json', importJson(npcs));
    if (Object.keys(objects).length) files.set('config/objects/imported.json', importJson(objects));
    if (Object.keys(items).length) files.set('config/items/imported.json', importJson(items));

    for (const [id, slug] of imported.models) files.set(`cache/models/${slug}.dat`, source.single(ARCHIVE.models, id)!);
    for (const [id, slug] of imported.framemaps) files.set(`cache/framemaps/${slug}.dat`, source.single(ARCHIVE.framemaps, id)!);
    for (const [id, slug] of imported.frames) {
        for (const [file, bytes] of source.store.groupFiles(ARCHIVE.frames, id)) {
            files.set(`cache/frames/${slug}/${file}.dat`, bytes);
        }
    }
    for (const [id, slug] of imported.sequences) {
        // Its checked frame sounds, where the check dropped or moved any; its own bytes otherwise
        const key = `sequences:${slug}`;
        const changed = key in result.droppedFrameSounds || key in result.remappedFrameSounds;
        files.set(
            `cache/sequences/${slug}.dat`,
            sequenceFileFor(id, source.config(CONFIG.sequences).get(id)!, definitions.sequences.get(id)!, changed),
        );
    }
    for (const [id, slug] of imported.varbits) files.set(`cache/varbits/${slug}.dat`, source.config(CONFIG.varbits).get(id)!);
    for (const [id, slug] of imported.varps) files.set(`cache/varps/${slug}.dat`, source.config(CONFIG.varps).get(id)!);
    for (const [id, slug] of imported.spotanims) {
        files.set(`cache/spotanims/${slug}.dat`, translateSpotAnim(id, source.config(CONFIG.spotanims).get(id)!));
    }
    for (const [id, slug] of imported.sounds) files.set(`cache/sounds/${slug}.dat`, source.single(SYNTHS, id)!);
    for (const [square, { map, locs }] of result.squares) {
        files.set(`cache/maps/m${square}.dat`, map);
        files.set(`cache/maps/l${square}.dat`, locs);
    }

    // The source numbers: the registries keep them where free, and the files name each other by them
    const numbers = Object.fromEntries(
        IMPORT_KINDS.filter(kind => imported[kind].size).map(kind => [
            kind,
            Object.fromEntries([...imported[kind]].map(([id, slug]) => [slug, id])),
        ]),
    );
    files.set('cache/numbers.json', importJson(numbers));
};
