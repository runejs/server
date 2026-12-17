import { ItemConfig } from '@engine/cache/item-codec';
import { type CacheRef, type RefResolver, nativeRefsOnly } from '@engine/config/cache-refs';

/**
 * The client-facing half of an item: what the game cache says about it, written in the item's config as its
 * `cache` block. Every field maps to one opcode of the client's item definition, and a field that is absent is
 * absent from the cache too, so the client's own default applies (name "null", value 1, zoom 2000, rotations and
 * offsets 0, resize 128, ambient and contrast 0, team 0, "Take" as the third ground option, "Drop" as the fifth
 * inventory option, no models). The build encodes exactly what is written here; nothing is filled in.
 *
 * A `cache` block is atomic: a variation's block replaces its base's block whole, and a preset never carries one.
 */
export interface ItemCacheConfiguration {
    /** Opcode 2. An item without a name is an unused id to the client. */
    name?: string;
    /** Opcode 12, in coins. */
    value?: number;
    /** Opcode 11. */
    stackable?: boolean;
    /** Opcode 16. */
    members?: boolean;
    /** Opcodes 35 to 39: the five inventory options, `null` for an empty slot. */
    inventory_options?: (string | null)[];
    /** Opcodes 30 to 34: the five ground options, `null` for an empty slot. Never write "Hidden"; write `null`. */
    ground_options?: (string | null)[];
    /** The 2D inventory model and its camera. */
    model?: {
        /** Opcode 1: the model, a 435 one's number or a key (cache-refs). */
        inventory?: CacheRef;
        /** Opcode 4. */
        zoom?: number;
        /** Opcodes 5, 6, 95. */
        rotation_x?: number;
        rotation_y?: number;
        rotation_z?: number;
        /** Opcodes 7, 8. */
        offset_x?: number;
        offset_y?: number;
    };
    /** The worn models, -1 for none, else a 435 one's number or a key (cache-refs). */
    wear?: {
        /** Opcodes 23, 24, 78. */
        male?: [CacheRef, CacheRef, CacheRef];
        /** Opcodes 25, 26, 79. */
        female?: [CacheRef, CacheRef, CacheRef];
        /** Opcodes 90, 92. */
        male_head?: [CacheRef, CacheRef];
        /** Opcodes 91, 93. */
        female_head?: [CacheRef, CacheRef];
        /** The byte opcode 23 carries after the first male model; only meaningful with one. */
        male_offset?: number;
        /** The byte opcode 25 carries after the first female model. */
        female_offset?: number;
    };
    /** Opcode 40: `[from, to]` colour pairs. */
    colours?: [number, number][];
    /** Opcode 41: `[from, to]` texture pairs. */
    rendering?: {
        /** Opcodes 110 to 112. */
        resize_x?: number;
        resize_y?: number;
        resize_z?: number;
        /** Opcode 113. */
        ambient?: number;
        /** Opcode 114, the stored byte; the client multiplies it by five. */
        contrast?: number;
    };
    /** Opcode 115. */
    team?: number;
    /**
     * True when the item can be noted. The loader derives `<key>:noted`, an item whose definition points at
     * this one and at the bank note template, and the registry gives the note its own id.
     */
    noted?: boolean;
    /**
     * Opcodes 100 to 109: the definitions the client draws for a stack of at least `amount`, by slot. A `null`
     * keeps a slot empty; trailing empty slots are left off. The named items are ordinary items, usually unnamed.
     */
    stack_variants?: ({ item: string; amount: number } | null)[];
}

/**
 * The item every note points at as its template: the bank note graphic the client draws the item's model on.
 */
export const NOTE_TEMPLATE_KEY = 'rs:bank_note_template';

export const NOTED_SUFFIX = ':noted';

const STACK_SLOTS = 10;

const modelTriple = (models: [number, number, number]): [number, number, number] | undefined =>
    models.some(model => model !== -1) ? [...models] : undefined;

const modelPair = (models: [number, number]): [number, number] | undefined =>
    models.some(model => model !== -1) ? [...models] : undefined;

const dropUndefined = <T extends object>(object: T): T | undefined => {
    const entries = Object.entries(object).filter(([, value]) => value !== undefined);
    return entries.length ? (Object.fromEntries(entries) as T) : undefined;
};

/**
 * The `cache` block for a decoded definition, as the import writes it. `keyOf` names the items a stack
 * variant slot refers to. Notes are not described here: a note is derived from `noted` on its base.
 */
export const cacheBlockFromDefinition = (definition: ItemConfig, keyOf: (id: number) => string, noted: boolean): ItemCacheConfiguration => {
    const { model2d, model3d, rendering } = definition;
    const block: ItemCacheConfiguration = {};

    if (definition.name !== null && definition.name !== undefined) {
        block.name = definition.name;
    }
    if (definition.value !== undefined) {
        block.value = definition.value;
    }
    if (definition.stackable) {
        block.stackable = true;
    }
    if (definition.members) {
        block.members = true;
    }
    if (definition.widgetOptions) {
        block.inventory_options = [...definition.widgetOptions];
    }
    if (definition.worldOptions) {
        block.ground_options = [...definition.worldOptions];
    }

    block.model = dropUndefined({
        inventory: model2d.widgetModel,
        zoom: model2d.zoom,
        rotation_x: model2d.rotationX,
        rotation_y: model2d.rotationY,
        rotation_z: model2d.rotationZ,
        offset_x: model2d.offsetX,
        offset_y: model2d.offsetY,
    });

    block.wear = dropUndefined({
        male: modelTriple(model3d.maleModels),
        female: modelTriple(model3d.femaleModels),
        male_head: modelPair(model3d.maleHeadModels),
        female_head: modelPair(model3d.femaleHeadModels),
        male_offset: model3d.maleModels[0] !== -1 ? model3d.maleModelOffset : undefined,
        female_offset: model3d.femaleModels[0] !== -1 ? model3d.femaleModelOffset : undefined,
    });

    if (definition.replacedColors) {
        block.colours = definition.replacedColors.map(pair => [...pair] as [number, number]);
    }

    block.rendering = dropUndefined({
        resize_x: rendering.resizeX,
        resize_y: rendering.resizeY,
        resize_z: rendering.resizeZ,
        ambient: rendering.ambient,
        contrast: rendering.contrast,
    });

    if (definition.teamId !== undefined) {
        block.team = definition.teamId;
    }
    if (noted) {
        block.noted = true;
    }
    if (definition.stackableIds) {
        const slots: ({ item: string; amount: number } | null)[] = [];
        for (let slot = 0; slot < STACK_SLOTS; slot++) {
            const id = definition.stackableIds[slot];
            slots.push(id === undefined ? null : { item: keyOf(id), amount: definition.stackableAmounts?.[slot] ?? 0 });
        }
        while (slots.length && slots[slots.length - 1] === null) {
            slots.pop();
        }
        block.stack_variants = slots;
    }

    return dropUndefined(block) ?? {};
};

/**
 * The definition the client reads for an item, from its `cache` block. `resolve` turns a key into its id and
 * throws for one the registry does not know.
 */
export const definitionFromCacheBlock = (
    gameId: number,
    block: ItemCacheConfiguration,
    resolve: (key: string) => number,
    ref: RefResolver = nativeRefsOnly,
): ItemConfig => {
    const definition = new ItemConfig();
    definition.gameId = gameId;
    const where = `Item ${gameId}'s models`;
    const models = (refs: CacheRef[]): number[] => refs.map(model => (model === -1 ? -1 : ref('models', model, where)));

    if (block.name !== undefined) {
        definition.name = block.name;
    }
    if (block.value !== undefined) {
        definition.value = block.value;
    }
    if (block.stackable) {
        definition.stackable = true;
    }
    if (block.members) {
        definition.members = true;
    }
    if (block.inventory_options) {
        definition.widgetOptions = padOptions(block.inventory_options);
    }
    if (block.ground_options) {
        definition.worldOptions = padOptions(block.ground_options);
    }

    const model = block.model ?? {};
    definition.model2d =
        dropUndefined({
            widgetModel: model.inventory === undefined ? undefined : ref('models', model.inventory, where),
            zoom: model.zoom,
            rotationX: model.rotation_x,
            rotationY: model.rotation_y,
            rotationZ: model.rotation_z,
            offsetX: model.offset_x,
            offsetY: model.offset_y,
        }) ?? {};

    const wear = block.wear ?? {};
    definition.model3d = {
        maleModels: (wear.male ? models(wear.male) : [-1, -1, -1]) as [number, number, number],
        femaleModels: (wear.female ? models(wear.female) : [-1, -1, -1]) as [number, number, number],
        maleHeadModels: (wear.male_head ? models(wear.male_head) : [-1, -1]) as [number, number],
        femaleHeadModels: (wear.female_head ? models(wear.female_head) : [-1, -1]) as [number, number],
    };
    if (definition.model3d.maleModels[0] !== -1) {
        definition.model3d.maleModelOffset = wear.male_offset ?? 0;
    }
    if (definition.model3d.femaleModels[0] !== -1) {
        definition.model3d.femaleModelOffset = wear.female_offset ?? 0;
    }

    if (block.colours) {
        definition.replacedColors = block.colours.map(pair => [...pair] as [number, number]);
    }

    const rendering = block.rendering ?? {};
    definition.rendering =
        dropUndefined({
            resizeX: rendering.resize_x,
            resizeY: rendering.resize_y,
            resizeZ: rendering.resize_z,
            ambient: rendering.ambient,
            contrast: rendering.contrast,
        }) ?? {};

    if (block.team !== undefined) {
        definition.teamId = block.team;
    }

    if (block.stack_variants) {
        const stackableIds: number[] = new Array(STACK_SLOTS);
        const stackableAmounts: number[] = new Array(STACK_SLOTS);
        block.stack_variants.forEach((variant, slot) => {
            if (variant) {
                stackableIds[slot] = resolve(variant.item);
                stackableAmounts[slot] = variant.amount;
            }
        });
        definition.stackableIds = stackableIds;
        definition.stackableAmounts = stackableAmounts;
    }

    return definition;
};

/**
 * The definition of a note: no name or model of its own, the client takes both from the item it is a note of
 * and draws the model on the template.
 */
export const noteDefinition = (gameId: number, ofId: number, templateId: number): ItemConfig => {
    const definition = new ItemConfig();
    definition.gameId = gameId;
    definition.bankNoteId = ofId;
    definition.bankNoteTemplate = templateId;
    return definition;
};

const padOptions = (options: (string | null)[]): string[] => {
    const padded: (string | null)[] = new Array(5).fill(null);
    options.slice(0, 5).forEach((option, slot) => {
        padded[slot] = option ?? null;
    });
    return padded as string[];
};
