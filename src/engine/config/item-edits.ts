import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import type { ItemDetails } from '@engine/config/item-config';

/**
 * Live edits to static items (`rs:`, and items added live, `<owner>:`): what an operator or the keeper changes on a running server, kept beside the
 * quest canon (`item-edits.json`) so it survives a restart and comes back to git with `canon.sh pull`, where
 * `items fold-edits` writes it into data/config/items. An edit is laid over the item's config as it is loaded, so the
 * server, and the definition sent to clients, are what a build from the folded files gives. The built cache itself
 * keeps encoding the committed config: clients are told of edits by the definition packet, and their cache CRC still
 * matches the build, so nobody is told to restart for an edit.
 */

export interface ItemEdit {
    examine?: string;
    weight?: number;
    tradable?: boolean;
    equipment_data?: Record<string, unknown>;
    cache?: {
        name?: string;
        value?: number;
        members?: boolean;
        inventory_options?: (string | null)[];
        ground_options?: (string | null)[];
        colours?: [number, number][];
        model?: Record<string, number>;
        wear?: Record<string, unknown>;
    };
}

const EDITABLE = ['examine', 'weight', 'tradable', 'equipment_data', 'cache'];
const EDITABLE_CACHE = ['name', 'value', 'members', 'inventory_options', 'ground_options', 'colours', 'model', 'wear'];
/** What would change other items' ids or how stacks merge: not live, a restart with the files changed. */
export const NOT_LIVE_CACHE: Record<string, string> = {
    noted: 'noting makes or removes a note item, with its own id',
    stack_variants: 'stack sizes are items with ids of their own',
    stackable: 'whether it stacks changes how every container holding it merges',
    textures: 'a 435 item has no texture swap (the client reads no opcode 41); recolour with colours',
};

/** An edit laid over a config: objects merge field by field, everything else (arrays included) is replaced. */
export const overlayConfig = <T>(base: T, patch: unknown): T => {
    if (patch === undefined) {
        return base;
    }
    if (
        patch === null ||
        typeof patch !== 'object' ||
        Array.isArray(patch) ||
        base === null ||
        typeof base !== 'object' ||
        Array.isArray(base)
    ) {
        return patch as T;
    }
    const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
    for (const [field, value] of Object.entries(patch)) {
        out[field] = overlayConfig(out[field], value);
    }
    return out as T;
};

/**
 * An edit laid over an item's config, as the loader and `items fold-edits` lay it: the overlay, and for an edit that
 * gives an item with no slot its first one, what equipping needs and an edit cannot name: `equippable`, and the
 * `equipment` and slot groups.
 */
export const applyItemEdit = <T>(config: T, edit: ItemEdit): T => {
    const out = overlayConfig(config, edit) as Record<string, unknown>;
    const slot = (edit.equipment_data as { equipment_slot?: unknown } | undefined)?.equipment_slot;
    const had = ((config as { equipment_data?: { equipment_slot?: unknown } } | undefined)?.equipment_data ?? {}).equipment_slot;
    if (typeof slot === 'string' && had === undefined) {
        out.equippable = true;
        out.groups = [...new Set([...((out.groups as string[] | undefined) ?? []), 'equipment', slot])];
    }
    return out as T;
};

/** The slots an item can be worn in, and the equipment types each one asks for. */
const SLOT_TYPES: Record<string, string[]> = {
    head: ['hat', 'medium_helmet', 'helmet', 'mask'],
    back: [],
    neck: [],
    main_hand: ['one_handed', 'two_handed'],
    off_hand: [],
    torso: ['torso', 'full_top'],
    legs: [],
    hands: [],
    feet: [],
    ring: [],
    quiver: [],
};
/** Slots the client never draws: a ring or arrows in the quiver has no worn models to show. */
const UNDRAWN_SLOTS = ['ring', 'quiver'];

/**
 * What is wrong with giving an item with no slot its first one. The worn models must already be in its cache block,
 * since a live item uses existing models only and they decide where it can be worn; the type the slot asks for must be
 * given; and it must offer Wear or Wield, or nobody could put it on.
 */
const firstSlotProblems = (slot: string, edit: ItemEdit, item: ItemDetails | undefined): string[] => {
    const problems: string[] = [];
    const types = SLOT_TYPES[slot];
    if (!types) {
        return [`"${slot}" is not an equipment slot (${Object.keys(SLOT_TYPES).join(', ')})`];
    }
    const type = (edit.equipment_data as { equipment_type?: unknown }).equipment_type;
    if (types.length && !types.includes(type as string)) {
        problems.push(`a ${slot} item needs an equipment_type: ${types.join(' or ')}`);
    }
    const wear = (edit.cache?.wear ?? {}) as { male?: number[]; female?: number[] };
    const drawn = [
        ...(wear.male ?? item?.definition?.model3d?.maleModels ?? []),
        ...(wear.female ?? item?.definition?.model3d?.femaleModels ?? []),
    ].some(model => model >= 0);
    if (!drawn && !UNDRAWN_SLOTS.includes(slot)) {
        problems.push(`it has no worn models in its cache block, so it cannot be worn in the ${slot} slot`);
    }
    const options = edit.cache?.inventory_options ?? item?.inventoryOptions ?? [];
    if (!options.some(option => typeof option === 'string' && /^(wear|wield|equip)$/i.test(option))) {
        problems.push('it offers no Wear or Wield option: give it one with cache.inventory_options');
    }
    return problems;
};

/** The models a cache block names that the cache does not have: a live item uses existing models only. */
export const modelProblems = (cache: { model?: object; wear?: object } | undefined, modelCount: number): string[] => {
    const models = [
        ...Object.entries(cache?.model ?? {})
            .filter(([field]) => field === 'inventory')
            .map(([, id]) => id),
        ...Object.entries(cache?.wear ?? {})
            .filter(([field]) => !field.endsWith('_offset'))
            .flatMap(([, ids]) => ids)
            .filter((id): id is number => typeof id === 'number' && id >= 0),
    ];
    return models
        .filter(model => !Number.isInteger(model) || model < 0 || model >= modelCount)
        .map(model => `model ${model} is not one the game has; live items use existing models only`);
};

/** What is wrong with an edit, before anything is applied. */
export const editProblems = (key: string, edit: ItemEdit, items: Record<string, ItemDetails>, modelCount: number): string[] => {
    const problems: string[] = [];
    if (key.startsWith('dq:')) {
        problems.push(`${key} is a quest item; a quest item is changed with dq_item`);
    } else if (/:noted$|:stack_\d+$/.test(key)) {
        problems.push(`${key} is made from another item; edit that one`);
    } else if (!items[key]) {
        problems.push(`${key} is not an item`);
    }
    for (const field of Object.keys(edit)) {
        if (!EDITABLE.includes(field)) {
            problems.push(`"${field}" cannot be edited live (${EDITABLE.join(', ')})`);
        }
    }
    for (const [field, value] of Object.entries(edit.cache ?? {})) {
        if (NOT_LIVE_CACHE[field]) {
            problems.push(`cache.${field} cannot change live: ${NOT_LIVE_CACHE[field]}`);
        } else if (!EDITABLE_CACHE.includes(field)) {
            problems.push(`cache.${field} is not something an item has (${EDITABLE_CACHE.join(', ')})`);
        } else if (field === 'name' && (typeof value !== 'string' || value.length === 0 || value.length > 40)) {
            problems.push('cache.name is 1 to 40 characters');
        } else if ((field === 'inventory_options' || field === 'ground_options') && (!Array.isArray(value) || value.length > 5)) {
            problems.push(`cache.${field} is at most five options, null for none`);
        }
    }
    problems.push(...modelProblems(edit.cache, modelCount));
    const slot = (edit.equipment_data as { equipment_slot?: string } | undefined)?.equipment_slot;
    const current = items[key]?.equipmentData?.equipmentSlot;
    if (slot !== undefined && current === undefined) {
        problems.push(...firstSlotProblems(slot, edit, items[key]));
    } else if (slot !== undefined && slot !== current) {
        problems.push("the equipment slot cannot change: the item's worn models belong to it");
    }
    if (edit.weight !== undefined && (typeof edit.weight !== 'number' || edit.weight < 0)) {
        problems.push('weight is kilograms, 0 or more');
    }
    return problems;
};

/** The edits, as kept on disk; each key's whole current edit. */
export class ItemEdits {
    private edits: Record<string, ItemEdit>;

    private constructor(private readonly path: string | null) {
        this.edits = path && existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, ItemEdit>) : {};
    }

    public static load(path: string | null): ItemEdits {
        return new ItemEdits(path);
    }

    public all(): Record<string, ItemEdit> {
        return { ...this.edits };
    }

    public keys(): string[] {
        return Object.keys(this.edits);
    }

    /** Lays `edit` over the key's current edit (a field given again replaces what it said before). */
    public set(key: string, edit: ItemEdit): void {
        this.edits[key] = overlayConfig(this.edits[key] ?? {}, edit);
        this.save();
    }

    /** Moves a key's edit to the key its item now has (a renamed live item). */
    public rename(from: string, to: string): void {
        if (from in this.edits) {
            this.edits[to] = this.edits[from];
            delete this.edits[from];
            this.save();
        }
    }

    /** Drops a key's edit: the item goes back to its committed config. */
    public remove(key: string): boolean {
        if (!(key in this.edits)) {
            return false;
        }
        delete this.edits[key];
        this.save();
        return true;
    }

    /** Reads the file again (a canon pull or push rewrote it). */
    public reload(): void {
        this.edits = this.path && existsSync(this.path) ? (JSON.parse(readFileSync(this.path, 'utf8')) as Record<string, ItemEdit>) : {};
    }

    private save(): void {
        if (!this.path) {
            return;
        }
        mkdirSync(dirname(this.path), { recursive: true });
        const temporary = `${this.path}.tmp`;
        writeFileSync(temporary, `${JSON.stringify(this.edits, null, 4)}\n`);
        renameSync(temporary, this.path);
    }
}
