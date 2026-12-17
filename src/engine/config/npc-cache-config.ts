import { NpcDefinition } from '@engine/cache/npc-codec';
import { type CacheRef, type RefResolver, nativeRefsOnly } from '@engine/config/cache-refs';

/**
 * An NPC config's `cache` block: what the client is told of the NPC, as data (docs/MODS.md#config), in place of the 435
 * cache's file. Every field is optional, as in the file: one the block leaves out is one the client defaults.
 * Transforms name the NPCs they turn into by key; models and animations are a 435 one's number or a key (cache-refs).
 */
export interface NpcCacheBlock {
    name?: string;
    models?: CacheRef[];
    head_models?: CacheRef[];
    /** Tiles across. */
    size?: number;
    combat_level?: number;
    animations?: {
        stand?: CacheRef;
        walk?: CacheRef;
        turn_left?: CacheRef;
        turn_right?: CacheRef;
        turn_around?: CacheRef;
        turn_right_quarter?: CacheRef;
        turn_left_quarter?: CacheRef;
    };
    /** Five right-click options, null for none ("Hidden" kept as written: the client reads it as none). */
    options?: (string | null)[];
    /** [colour the model has, colour drawn]. */
    colours?: [number, number][];
    scale_x?: number;
    scale_y?: number;
    ambient?: number;
    contrast?: number;
    head_icon?: number;
    turn_speed?: number;
    /** False: not drawn on the minimap. */
    minimap?: false;
    /** True: drawn over what shares its tile. */
    render_priority?: true;
    /** False: cannot be clicked. */
    clickable?: false;
    /** What it turns into for a player: by a varbit or a varp (null for neither), the NPC by key at each value. */
    /** The varbit or varp by number (a 435 one) or key (a mod's), null for neither. */
    transforms?: { varbit: CacheRef | null; varp: CacheRef | null; children: (string | null)[] };
}

const definedEntries = <T extends object>(object: T): T =>
    Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined)) as T;

/** The block a definition makes; `keyOf` names a transform's child (undefined for an id no key has: an error). */
export const npcBlockFromDefinition = (npc: NpcDefinition, keyOf: (id: number) => string | undefined): NpcCacheBlock => {
    const animations = definedEntries({
        stand: npc.standAnimation,
        walk: npc.walkAnimation,
        turn_left: npc.turnLeftAnimation,
        turn_right: npc.turnRightAnimation,
        turn_around: npc.turnAroundAnimation,
        turn_right_quarter: npc.turnRightQuarterAnimation,
        turn_left_quarter: npc.turnLeftQuarterAnimation,
    });
    const transforms = npc.transforms && {
        varbit: npc.transforms.varbit === -1 ? null : npc.transforms.varbit,
        varp: npc.transforms.varp === -1 ? null : npc.transforms.varp,
        children: npc.transforms.children.map(child => {
            if (child === -1) {
                return null;
            }
            const key = keyOf(child);
            if (!key) {
                throw new Error(`NPC ${npc.gameId} turns into NPC ${child}, which has no key.`);
            }
            return key;
        }),
    };
    return definedEntries({
        name: npc.name,
        models: npc.models && [...npc.models],
        head_models: npc.headModels && [...npc.headModels],
        size: npc.size,
        combat_level: npc.combatLevel,
        animations: Object.keys(animations).length ? animations : undefined,
        options: npc.options && [...npc.options],
        colours: npc.colours?.map(([from, to]) => [from, to] as [number, number]),
        scale_x: npc.scaleX,
        scale_y: npc.scaleY,
        ambient: npc.ambient,
        contrast: npc.contrast,
        head_icon: npc.headIcon,
        turn_speed: npc.turnSpeed,
        minimap: npc.hiddenOnMinimap ? (false as const) : undefined,
        render_priority: npc.renderPriority ? (true as const) : undefined,
        clickable: npc.unclickable ? (false as const) : undefined,
        transforms,
    });
};

/**
 * The definition a block makes at `gameId`; `idOf` gives a transform child's id (undefined for an unknown key: an
 * error), `ref` a model's or an animation's.
 */
export const npcDefinitionFromBlock = (
    gameId: number,
    block: NpcCacheBlock,
    idOf: (key: string) => number | undefined,
    ref: RefResolver = nativeRefsOnly,
): NpcDefinition => {
    const npc = new NpcDefinition();
    npc.gameId = gameId;
    const animations = block.animations ?? {};
    const where = `NPC ${gameId}`;
    const sequence = (animation: CacheRef | undefined, name: string) =>
        animation === undefined ? undefined : ref('sequences', animation, `${where}'s ${name} animation`);
    const fields: Partial<NpcDefinition> = {
        name: block.name,
        models: block.models?.map(model => ref('models', model, `${where}'s models`)),
        headModels: block.head_models?.map(model => ref('models', model, `${where}'s head models`)),
        size: block.size,
        combatLevel: block.combat_level,
        standAnimation: sequence(animations.stand, 'stand'),
        walkAnimation: sequence(animations.walk, 'walk'),
        turnLeftAnimation: sequence(animations.turn_left, 'turn left'),
        turnRightAnimation: sequence(animations.turn_right, 'turn right'),
        turnAroundAnimation: sequence(animations.turn_around, 'turn around'),
        turnRightQuarterAnimation: sequence(animations.turn_right_quarter, 'quarter turn right'),
        turnLeftQuarterAnimation: sequence(animations.turn_left_quarter, 'quarter turn left'),
        options: block.options && [...block.options],
        colours: block.colours?.map(([from, to]) => [from, to] as [number, number]),
        scaleX: block.scale_x,
        scaleY: block.scale_y,
        ambient: block.ambient,
        contrast: block.contrast,
        headIcon: block.head_icon,
        turnSpeed: block.turn_speed,
        hiddenOnMinimap: block.minimap === false ? true : undefined,
        renderPriority: block.render_priority === true ? true : undefined,
        unclickable: block.clickable === false ? true : undefined,
        transforms: block.transforms && {
            varbit: block.transforms.varbit === null ? -1 : ref('varbits', block.transforms.varbit, `${where}'s transforms`),
            varp: block.transforms.varp === null ? -1 : ref('varps', block.transforms.varp, `${where}'s transforms`),
            children: block.transforms.children.map(child => {
                if (child === null) {
                    return -1;
                }
                const id = idOf(child);
                if (id === undefined) {
                    throw new Error(`NPC ${gameId} turns into ${child}, which is not an NPC.`);
                }
                return id;
            }),
        },
    };
    return Object.assign(npc, definedEntries(fields));
};
