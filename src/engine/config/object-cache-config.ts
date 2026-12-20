import { ObjectDefinition } from '@engine/cache/object-codec';
import { type CacheRef, type RefResolver, nativeRefsOnly } from '@engine/config/cache-refs';

/**
 * An object config's `cache` block: what the client is told of an object a mod or the game adds (docs/MODS.md#config),
 * every field optional as in the file. A transform names each object it turns into by key, or a 435 object by number
 * as `rs:object/<id>`; models and the animation are a 435 one's number or a key (cache-refs).
 */
export interface ObjectCacheBlock {
    name?: string;
    /** Models with the location type each is for, [model, type]. */
    typed_models?: [CacheRef, number][];
    /** Models for every location type. */
    models?: CacheRef[];
    size_x?: number;
    size_y?: number;
    /** False: projectiles pass and nothing is stopped by it (opcode 17). */
    solid?: false;
    /** False: its tiles stay walkable (opcode 18). */
    blocks?: false;
    /** 1: it can be interacted with; 0: it cannot, whatever its options say. */
    interactive?: number;
    adjust_to_terrain?: true;
    non_flat_shading?: true;
    wall?: true;
    /** Its idle animation, 65535 for none. */
    animation?: CacheRef;
    decor_displacement?: number;
    ambient?: number;
    contrast?: number;
    /** Five right-click options, null for none ("Hidden" kept as written: the client reads it as none). */
    options?: (string | null)[];
    /** [colour the model has, colour drawn]. */
    colours?: [number, number][];
    map_icon?: number;
    mirrored?: true;
    /** False: casts no shadow. */
    shadow?: false;
    scale_x?: number;
    scale_height?: number;
    scale_y?: number;
    map_scene?: number;
    blocking_mask?: number;
    offset_x?: number;
    offset_height?: number;
    offset_y?: number;
    obstructs_ground?: true;
    hollow?: true;
    supports_items?: number;
    /** The varbit or varp by number (a 435 one) or key (a mod's), null for neither. */
    transforms?: { varbit: CacheRef | null; varp: CacheRef | null; children: (string | null)[] };
    /** A sound effect by number (the 435's) or key (a mod's), heard within `distance` tiles. */
    ambient_sound?: { sound: CacheRef; distance: number };
    random_sounds?: { min_delay: number; max_delay: number; distance: number; sounds: CacheRef[] };
}

/** How a 435 object is named where a key is wanted: by its number. */
export const NATIVE_OBJECT_PREFIX = 'rs:object/';

const definedEntries = <T extends object>(object: T): T =>
    Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined)) as T;

/** The block a definition makes; `keyOf` names a transform's child (an object with no key is named by number). */
export const objectBlockFromDefinition = (object: ObjectDefinition, keyOf: (id: number) => string | undefined): ObjectCacheBlock =>
    definedEntries({
        name: object.name,
        typed_models: object.typedModels?.map(([model, type]) => [model, type] as [number, number]),
        models: object.models && [...object.models],
        size_x: object.sizeX,
        size_y: object.sizeY,
        solid: object.notSolid ? (false as const) : undefined,
        blocks: object.notBlocking ? (false as const) : undefined,
        interactive: object.interactive,
        adjust_to_terrain: object.adjustToTerrain ? (true as const) : undefined,
        non_flat_shading: object.nonFlatShading ? (true as const) : undefined,
        wall: object.wall ? (true as const) : undefined,
        animation: object.animation,
        decor_displacement: object.decorDisplacement,
        ambient: object.ambient,
        contrast: object.contrast,
        options: object.options && [...object.options],
        colours: object.colours?.map(([from, to]) => [from, to] as [number, number]),
        map_icon: object.mapIcon,
        mirrored: object.mirrored ? (true as const) : undefined,
        shadow: object.noShadow ? (false as const) : undefined,
        scale_x: object.scaleX,
        scale_height: object.scaleHeight,
        scale_y: object.scaleY,
        map_scene: object.mapScene,
        blocking_mask: object.blockingMask,
        offset_x: object.offsetX,
        offset_height: object.offsetHeight,
        offset_y: object.offsetY,
        obstructs_ground: object.obstructsGround ? (true as const) : undefined,
        hollow: object.hollow ? (true as const) : undefined,
        supports_items: object.supportsItems,
        transforms: object.transforms && {
            varbit: object.transforms.varbit === -1 ? null : object.transforms.varbit,
            varp: object.transforms.varp === -1 ? null : object.transforms.varp,
            children: object.transforms.children.map(child => (child === -1 ? null : (keyOf(child) ?? `${NATIVE_OBJECT_PREFIX}${child}`))),
        },
        ambient_sound: object.ambientSound && { ...object.ambientSound },
        random_sounds: object.randomSounds && {
            min_delay: object.randomSounds.minDelay,
            max_delay: object.randomSounds.maxDelay,
            distance: object.randomSounds.distance,
            sounds: [...object.randomSounds.sounds],
        },
    });

/** An object's animation when it has none. */
const NO_ANIMATION = 65535;

/**
 * The definition a block makes at `gameId`; `idOf` gives a transform child's id for a key (`rs:object/<n>` is n), and
 * undefined for one that is not an object: an error.
 */
export const objectDefinitionFromBlock = (
    gameId: number,
    block: ObjectCacheBlock,
    idOf: (key: string) => number | undefined,
    ref: RefResolver = nativeRefsOnly,
): ObjectDefinition => {
    const where = `Object ${gameId}`;
    const childId = (child: string): number => {
        const id = child.startsWith(NATIVE_OBJECT_PREFIX) ? Number(child.slice(NATIVE_OBJECT_PREFIX.length)) : idOf(child);
        if (id === undefined || !Number.isInteger(id)) {
            throw new Error(`Object ${gameId} turns into ${child}, which is not an object.`);
        }
        return id;
    };
    const fields: Partial<ObjectDefinition> = {
        name: block.name,
        typedModels: block.typed_models?.map(([model, type]) => [ref('models', model, `${where}'s models`), type] as [number, number]),
        models: block.models?.map(model => ref('models', model, `${where}'s models`)),
        sizeX: block.size_x,
        sizeY: block.size_y,
        notSolid: block.solid === false ? true : undefined,
        notBlocking: block.blocks === false ? true : undefined,
        interactive: block.interactive,
        adjustToTerrain: block.adjust_to_terrain,
        nonFlatShading: block.non_flat_shading,
        wall: block.wall,
        animation:
            block.animation === undefined || block.animation === NO_ANIMATION
                ? block.animation
                : ref('sequences', block.animation, `${where}'s animation`),
        decorDisplacement: block.decor_displacement,
        ambient: block.ambient,
        contrast: block.contrast,
        options: block.options && [...block.options],
        colours: block.colours?.map(([from, to]) => [from, to] as [number, number]),
        mapIcon: block.map_icon,
        mirrored: block.mirrored,
        noShadow: block.shadow === false ? true : undefined,
        scaleX: block.scale_x,
        scaleHeight: block.scale_height,
        scaleY: block.scale_y,
        mapScene: block.map_scene,
        blockingMask: block.blocking_mask,
        offsetX: block.offset_x,
        offsetHeight: block.offset_height,
        offsetY: block.offset_y,
        obstructsGround: block.obstructs_ground,
        hollow: block.hollow,
        supportsItems: block.supports_items,
        transforms: block.transforms && {
            varbit: block.transforms.varbit === null ? -1 : ref('varbits', block.transforms.varbit, `${where}'s transforms`),
            varp: block.transforms.varp === null ? -1 : ref('varps', block.transforms.varp, `${where}'s transforms`),
            children: block.transforms.children.map(child => (child === null ? -1 : childId(child))),
        },
        ambientSound: block.ambient_sound && {
            sound: ref('sounds', block.ambient_sound.sound, `${where}'s ambient sound`),
            distance: block.ambient_sound.distance,
        },
        randomSounds: block.random_sounds && {
            minDelay: block.random_sounds.min_delay,
            maxDelay: block.random_sounds.max_delay,
            distance: block.random_sounds.distance,
            sounds: block.random_sounds.sounds.map(sound => ref('sounds', sound, `${where}'s random sounds`)),
        },
    };
    const object = Object.assign(new ObjectDefinition(), definedEntries(fields));
    object.gameId = gameId;
    return object;
};
