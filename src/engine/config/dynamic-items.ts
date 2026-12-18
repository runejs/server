import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import { encodeItemFile } from '@engine/cache/item-codec';
import { type EquipmentLimits, bonusTotal, bonusesOf } from '@engine/config/equipment-limits';
import { type EquipmentData, ItemDetails, type WeaponStyle } from '@engine/config/item-config';
import { ITEM_ID_END, NATIVE_ITEM_COUNT } from '@engine/config/item-registry';

/**
 * Items a running server adds: a quest's own grail, cloned from an existing item with its own name, examine and
 * colours. They never enter the JS5 cache; the client is sent their definitions (see the definition packet), so they
 * can appear while the game runs.
 *
 * Their ids come from the one item allocator (docs/MODS.md#numbering): the lowest number no item holds. A canon
 * item's is permanent, recorded in a ledger kept with the content that declares it; a staged item's (content not
 * canon yet) is provisional, held in memory, possibly different after a restart, which saves never notice: they name
 * items by key.
 */

/** Gives a number: the lowest no item holds, skipping what `skip` says is taken (the item registry's `lowestFree`). */
export type ItemNumbers = (skip: (id: number) => boolean) => number;

/** The lowest number past the game's items that `skip` leaves: the allocator without a registry (a test, a tool). */
export const standaloneItemNumbers: ItemNumbers = skip => {
    for (let id = NATIVE_ITEM_COUNT; id < ITEM_ID_END; id++) {
        if (!skip(id)) {
            return id;
        }
    }
    throw new Error('No item ids are left: item ids are 16 bits.');
};

/** What content says about an item it adds. Only what recolouring an existing model allows: no new models. */
export interface DynamicItemDeclaration {
    /** The item's key, `dq:<quest>/<item>` for a quest's. */
    key: string;
    /** The item it starts as a copy of: models, worn models, weight, equipment, everything not overridden. */
    clone: string;
    name?: string;
    examine?: string;
    /** `[from, to]` 16-bit HSL colour pairs, replacing the clone's. */
    colours?: [number, number][];
    /** The five inventory options, `null` for none. */
    options?: (string | null)[];
    value?: number;
    stackable?: boolean;
    weight?: number;
    /** False makes a wearable clone something only to carry: no equipment data, no Wield or Wear option. */
    wearable?: boolean;
    /** What a wearable clone does, over the clone's: field by field. Slot and equipment type stay the clone's. */
    equipment?: EquipmentDeclaration;
}

export interface EquipmentDeclaration {
    requirements?: { skills?: Record<string, number> };
    /** stab, slash, crush, magic, ranged, and speed (ticks between attacks). */
    offensive?: Record<string, number>;
    defensive?: Record<string, number>;
    /** strength, prayer, ranged_strength, magic_damage. */
    skill?: Record<string, number>;
    /** Only for a weapon: its style (a combat style table), the animations that style plays, its reach. */
    weapon?: {
        style?: string;
        animations?: { attack?: Record<string, number>; block?: number; stand?: number; walk?: number; run?: number };
        attack_range?: number;
    };
}

const SKILLS = [
    'attack',
    'defence',
    'strength',
    'hitpoints',
    'ranged',
    'prayer',
    'magic',
    'cooking',
    'woodcutting',
    'fletching',
    'fishing',
    'firemaking',
    'crafting',
    'smithing',
    'mining',
    'herblore',
    'agility',
    'thieving',
    'slayer',
    'farming',
    'runecrafting',
    'construction',
];
const BONUS_GROUPS: Record<'offensive' | 'defensive' | 'skill', string[]> = {
    offensive: ['stab', 'slash', 'crush', 'magic', 'ranged', 'speed'],
    defensive: ['stab', 'slash', 'crush', 'magic', 'ranged'],
    skill: ['strength', 'prayer', 'ranged_strength', 'magic_damage'],
};

/** A clone's equipment data with a declaration's over it; the clone's own is not touched. */
export const applyEquipment = (base: EquipmentData, declared: EquipmentDeclaration): EquipmentData => {
    const out = JSON.parse(JSON.stringify(base)) as EquipmentData;
    if (declared.requirements?.skills) {
        out.requirements = {
            ...(out.requirements ?? {}),
            skills: { ...(out.requirements?.skills ?? {}), ...declared.requirements.skills },
        };
    }
    if (declared.offensive) {
        out.offensiveBonuses = { ...(out.offensiveBonuses ?? {}), ...declared.offensive };
    }
    if (declared.defensive) {
        out.defensiveBonuses = { ...(out.defensiveBonuses ?? {}), ...declared.defensive };
    }
    if (declared.skill) {
        out.skillBonuses = { ...(out.skillBonuses ?? {}), ...declared.skill };
    }
    const weapon = declared.weapon;
    if (weapon && out.weaponInfo) {
        const styleChanged = weapon.style !== undefined && weapon.style !== out.weaponInfo.style;
        if (weapon.style !== undefined) {
            out.weaponInfo.style = weapon.style as WeaponStyle;
        }
        if (weapon.attack_range !== undefined) {
            out.weaponInfo.attack_range = weapon.attack_range;
        }
        if (weapon.animations || styleChanged) {
            // A new style plays its own attacks, all declared (validation sees to it); block, stand, walk and run stay
            // the clone's unless declared.
            const current = out.weaponInfo.animations;
            const { attack, ...rest } = weapon.animations ?? {};
            out.weaponInfo.animations = {
                ...(current ? { stand: current.stand, walk: current.walk, run: current.run } : {}),
                ...rest,
                // Validation refuses animations without a block animation, declared or the clone's.
                block: (rest.block ?? current?.block) as number,
                attack: { ...(styleChanged ? {} : (current?.attack ?? {})), ...(attack ?? {}) },
            };
        }
    }
    return out;
};

/**
 * What is wrong with a quest item's stats (errors) and what the keeper should look at (warnings): limits come from the
 * game's own items in the clone's slot.
 */
export const equipmentProblems = (
    declaration: DynamicItemDeclaration,
    base: ItemDetails | null,
    limits: EquipmentLimits | null,
): { errors: string[]; warnings: string[] } => {
    const declared = declaration.equipment;
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!declared || !base) {
        return { errors, warnings };
    }
    if (!base.equipmentData || declaration.wearable === false) {
        errors.push('only a wearable item has stats: its clone is not worn, or it is declared not wearable');
        return { errors, warnings };
    }
    for (const [skill, level] of Object.entries(declared.requirements?.skills ?? {})) {
        if (!SKILLS.includes(skill)) {
            errors.push(`a requirement names "${skill}", which is not a skill`);
        } else if (!Number.isInteger(level) || level < 1 || level > 99) {
            errors.push(`a ${skill} requirement is a level from 1 to 99, not ${level}`);
        }
    }
    const slot = base.equipmentData.equipmentSlot;
    const slotLimits = limits?.slots[slot];
    for (const group of ['offensive', 'defensive', 'skill'] as const) {
        for (const [name, value] of Object.entries(declared[group] ?? {})) {
            if (!BONUS_GROUPS[group].includes(name)) {
                errors.push(`"${group}.${name}" is not a bonus (${group}: ${BONUS_GROUPS[group].join(', ')})`);
                continue;
            }
            if (!Number.isInteger(value)) {
                errors.push(`${group}.${name} is a whole number, not ${value}`);
                continue;
            }
            const range = slotLimits?.ranges[`${group}.${name}`] ?? [0, 0];
            if (slotLimits && (value < range[0] || value > range[1])) {
                errors.push(`${group}.${name} ${value} is outside what the game's ${slot} items have (${range[0]} to ${range[1]})`);
            }
        }
    }
    const weapon = declared.weapon;
    if (weapon) {
        if (!base.equipmentData.weaponInfo) {
            errors.push('only a weapon has weapon data; the clone is not one');
        } else {
            const style = weapon.style ?? base.equipmentData.weaponInfo.style;
            const needed = limits?.styles[style];
            if (limits && !needed) {
                errors.push(`"${style}" is not a weapon style (combat-styles.json)`);
            }
            const changedStyle = weapon.style !== undefined && weapon.style !== base.equipmentData.weaponInfo.style;
            const attack = {
                ...(changedStyle ? {} : (base.equipmentData.weaponInfo.animations?.attack ?? {})),
                ...(weapon.animations?.attack ?? {}),
            };
            if (
                (weapon.animations || changedStyle) &&
                weapon.animations?.block === undefined &&
                base.equipmentData.weaponInfo.animations?.block === undefined
            ) {
                errors.push('a weapon with attack animations needs a block animation, and its clone has none');
            }
            const missing = (needed ?? []).filter(name => attack[name] === undefined);
            if (missing.length) {
                errors.push(`the ${style} style also needs attack animations for: ${missing.join(', ')}`);
            }
            const ids = [
                ...Object.values(weapon.animations?.attack ?? {}),
                weapon.animations?.block,
                weapon.animations?.stand,
                weapon.animations?.walk,
                weapon.animations?.run,
            ].filter((id): id is number => id !== undefined);
            for (const id of ids) {
                if (!Number.isInteger(id) || id < 0 || (limits && id >= limits.sequenceCount)) {
                    errors.push(`animation ${id} is not one the game has`);
                }
            }
            if (
                weapon.attack_range !== undefined &&
                (!Number.isInteger(weapon.attack_range) || weapon.attack_range < 1 || weapon.attack_range > 10)
            ) {
                errors.push(`attack_range is 1 to 10 tiles, not ${weapon.attack_range}`);
            }
        }
    }
    if (!errors.length && slotLimits) {
        const total = bonusTotal(applyEquipment(base.equipmentData, declared));
        if (total > slotLimits.best) {
            warnings.push(
                `its bonuses total ${total}, above the best ${slot} item in the game (${slotLimits.bestKey}, ${slotLimits.best}): is that what the story wants?`,
            );
        }
    }
    return { errors, warnings };
};

const MAX_NAME_LENGTH = 40;
const WEAR_OPTIONS = ['wield', 'wear'];

/** What is wrong with a declaration, before any id is spent on it. */
export const declarationProblems = (declaration: DynamicItemDeclaration, base: ItemDetails | null): string[] => {
    const problems: string[] = [];
    if (!base) {
        problems.push(`${declaration.clone} is not an item to clone`);
    }
    if (declaration.name !== undefined && (declaration.name.length === 0 || declaration.name.length > MAX_NAME_LENGTH)) {
        problems.push(`the name must be 1 to ${MAX_NAME_LENGTH} characters`);
    }
    for (const [from, to] of declaration.colours ?? []) {
        if (![from, to].every(value => Number.isInteger(value) && value >= 0 && value <= 0xffff)) {
            problems.push(`colour and texture pairs are two numbers from 0 to 65535, not [${from}, ${to}]`);
        }
    }
    if (declaration.options && declaration.options.length > 5) {
        problems.push('an item has at most five inventory options');
    }
    if (declaration.value !== undefined && (!Number.isInteger(declaration.value) || declaration.value < 0)) {
        problems.push('the value is a whole number of coins');
    }
    return problems;
};

/**
 * The item a declaration describes, under `id`: a deep copy of the clone with the overrides applied. A quest item is
 * untradeable, never noted and has no stack sizes, whatever its clone had.
 */
export const resolveDynamicItem = (declaration: DynamicItemDeclaration, base: ItemDetails, id: number): ItemDetails => {
    const copy = JSON.parse(JSON.stringify(base)) as ItemDetails;
    const definition = copy.definition;
    definition.gameId = id;
    delete definition.bankNoteId;
    delete definition.bankNoteTemplate;
    delete definition.stackableIds;
    delete definition.stackableAmounts;
    delete definition.tradable;

    if (declaration.name !== undefined) {
        definition.name = declaration.name;
    }
    if (declaration.colours !== undefined) {
        definition.replacedColors = declaration.colours.map(([from, to]) => [from, to]);
    }
    if (declaration.value !== undefined) {
        definition.value = declaration.value;
    }
    if (declaration.stackable !== undefined) {
        definition.stackable = declaration.stackable || undefined;
    }
    let options = declaration.options ?? definition.widgetOptions;
    if (declaration.wearable === false) {
        options = options?.map(option => (option && WEAR_OPTIONS.includes(option.toLowerCase()) ? null : option));
    }
    if (options) {
        definition.widgetOptions = [...options, null, null, null, null, null].slice(0, 5);
    }

    const item: ItemDetails = Object.assign(new ItemDetails(), copy);
    item.key = declaration.key;
    item.gameId = id;
    item.name = definition.name ?? '';
    item.examine = declaration.examine ?? base.examine;
    item.value = definition.value ?? 0;
    item.stackable = Boolean(definition.stackable);
    item.tradable = false;
    item.weight = declaration.weight ?? base.weight;
    item.inventoryOptions = (definition.widgetOptions ?? []) as string[];
    item.definition = definition;
    // Untradeable, never noted, no stack sizes: whatever the clone had.
    for (const field of ['bankNoteId', 'bankNoteTemplate', 'stackableIds', 'stackableAmounts'] as const) {
        delete (item as Partial<ItemDetails>)[field];
    }
    if (declaration.wearable === false) {
        delete (item as Partial<ItemDetails>).equipmentData;
        item.equippable = false;
    } else if (declaration.equipment && base.equipmentData) {
        item.equipmentData = applyEquipment(base.equipmentData, declaration.equipment);
    }
    return item;
};

/** The bytes the client decodes the item from, as a cache file would hold them. */
export const encodeDynamicItem = (item: ItemDetails): Buffer => encodeItemFile(item.definition);

export interface LedgerData {
    next: { item: number };
    items: Record<string, number>;
}

/**
 * The permanent ids of items content adds, kept with that content (`data/quests/dynamic/ids.json`, the canon volume
 * on the host, committed with the quest that uses them). Append-only: an id once given is that key's forever, even
 * after the key's declaration is gone, because saves and clients may hold it.
 */
export class DynamicItemLedger {
    private readonly byKey = new Map<string, number>();
    private readonly byId = new Map<number, string>();
    private next = 0;

    public constructor(
        private readonly path: string | null,
        private readonly numbers: ItemNumbers = standaloneItemNumbers,
    ) {}

    public static load(path: string, numbers: ItemNumbers = standaloneItemNumbers): DynamicItemLedger {
        const ledger = new DynamicItemLedger(path, numbers);
        ledger.merge(DynamicItemLedger.read(path));
        return ledger;
    }

    private static read(path: string): LedgerData {
        return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as LedgerData) : { next: { item: 0 }, items: {} };
    }

    /**
     * Takes in another copy of the ledger (the file again, after a canon push or pull): every entry the two share
     * must agree, and the union is kept, so an older copy written over a newer one loses nothing this server knows.
     * @throws when a key has two ids or an id two keys: then saves could already hold an id that means two things.
     */
    public merge(data: LedgerData): void {
        for (const [key, id] of Object.entries(data.items ?? {})) {
            const known = this.byKey.get(key);
            const owner = this.byId.get(id);
            if ((known !== undefined && known !== id) || (owner !== undefined && owner !== key)) {
                throw new Error(
                    `The item ledger disagrees with itself: ${key} is ${id} there but ${known ?? '(none)'} here, ` +
                        `and ${id} is ${owner ?? '(none)'} here. Find which copy is right before anything else loads.`,
                );
            }
            if (id < NATIVE_ITEM_COUNT) {
                throw new Error(`The item ledger gives ${key} id ${id}, one of the game's own items (below ${NATIVE_ITEM_COUNT}).`);
            }
            this.byKey.set(key, id);
            this.byId.set(id, key);
            this.next = Math.max(this.next, id + 1);
        }
        this.next = Math.max(this.next, data.next?.item ?? 0);
    }

    /** Reads the file again and merges it in. */
    public reload(): void {
        if (this.path) {
            this.merge(DynamicItemLedger.read(this.path));
        }
    }

    public idOf(key: string): number | undefined {
        return this.byKey.get(key);
    }

    /** Whether an id is held here: a canon quest item's, kept for good. */
    public holdsId(id: number): boolean {
        return this.byId.has(id);
    }

    /**
     * The key's permanent id, giving it the lowest free one, and writing the ledger, when it has none; `skip` names
     * numbers held elsewhere that the allocator may not see (a staged item's).
     */
    public allocate(key: string, skip: (id: number) => boolean = () => false): number {
        // What is on disk first: another writer's entries are kept, and a disagreement stops this before any id is spent.
        this.reload();
        const existing = this.byKey.get(key);
        if (existing !== undefined) {
            return existing;
        }
        const id = this.numbers(other => this.byId.has(other) || skip(other));
        this.byKey.set(key, id);
        this.byId.set(id, key);
        this.next = Math.max(this.next, id + 1);
        this.save();
        return id;
    }

    public toJSON(): LedgerData {
        return { next: { item: this.next }, items: Object.fromEntries([...this.byKey].sort((a, b) => a[1] - b[1])) };
    }

    private save(): void {
        if (!this.path) {
            return;
        }
        mkdirSync(dirname(this.path), { recursive: true });
        const temporary = `${this.path}.tmp`;
        writeFileSync(temporary, `${JSON.stringify(this.toJSON(), null, 4)}\n`);
        renameSync(temporary, this.path);
    }
}

/** Hands out provisional ids in memory, from the one allocator; a key keeps its id for as long as this server runs. */
export class ProvisionalItemIds {
    private readonly byKey = new Map<string, number>();
    private readonly ids = new Set<number>();

    public constructor(private readonly numbers: ItemNumbers = standaloneItemNumbers) {}

    public idOf(key: string): number | undefined {
        return this.byKey.get(key);
    }

    /** Whether an id is held here, for as long as this server runs. */
    public holdsId(id: number): boolean {
        return this.ids.has(id);
    }

    public allocate(key: string, skip: (id: number) => boolean = () => false): number {
        const existing = this.byKey.get(key);
        if (existing !== undefined) {
            return existing;
        }
        const id = this.numbers(other => this.ids.has(other) || skip(other));
        this.byKey.set(key, id);
        this.ids.add(id);
        return id;
    }
}

/**
 * The items content has declared, registered in the server's item maps (so `findItem`, `gameId`, saves and the
 * containers know them like any other item) under a permanent id when the declaration is canon and a provisional one
 * when it is not. Listeners hear of every item that appears or changes, with the id it had before if it moved, to
 * tell the clients.
 */
export class DynamicItems {
    private readonly declared = new Map<string, DynamicItemDeclaration>();
    /** For an item not yet canon: the players whose staged beats bring it in, who alone are sent it. */
    private readonly stagedFor = new Map<string, Set<string>>();
    private readonly listeners: ((item: ItemDetails, previousId?: number) => void)[] = [];

    /**
     * @param maps The server's item maps, read at every use: the config handler replaces them when configs reload.
     */
    public constructor(
        public readonly ledger: DynamicItemLedger,
        private readonly provisional: ProvisionalItemIds,
        private readonly maps: () => { items: Record<string, ItemDetails>; itemIds: Record<number, string> },
        /** What the game's own items allow, for judging a declared item's stats; none, no stat limits. */
        private readonly limits: () => EquipmentLimits | null = () => null,
    ) {}

    /** What the keeper should look at in a declaration that is otherwise fine. */
    public warnings(declaration: DynamicItemDeclaration): string[] {
        return equipmentProblems(declaration, this.items[declaration.clone] ?? null, this.limits()).warnings;
    }

    /** Whether an id is held by a quest item, canon or staged. */
    public holdsId(id: number): boolean {
        return this.ledger.holdsId(id) || this.provisional.holdsId(id);
    }

    private get items(): Record<string, ItemDetails> {
        return this.maps().items;
    }

    private get itemIds(): Record<number, string> {
        return this.maps().itemIds;
    }

    /** The keys declared so far. */
    public keys(): string[] {
        return [...this.declared.keys()];
    }

    public onChange(listener: (item: ItemDetails, previousId?: number) => void): void {
        this.listeners.push(listener);
    }

    /**
     * Who an item is for: null when everyone (canon, or not a declared item), otherwise the players whose staged
     * beats bring it in. A client is sent only the items it is for, and any it holds.
     */
    public playersFor(key: string): ReadonlySet<string> | null {
        return this.stagedFor.get(key) ?? null;
    }

    /** Every item declared so far, as the server has it now. */
    public all(): ItemDetails[] {
        return [...this.declared.keys()].map(key => this.items[key]).filter((item): item is ItemDetails => !!item);
    }

    public isDeclared(key: string): boolean {
        return this.declared.has(key);
    }

    /** What would be wrong with declaring this, without declaring it. */
    public problems(declaration: DynamicItemDeclaration): string[] {
        if (this.items[declaration.key] && !this.declared.has(declaration.key)) {
            return [`${declaration.key} is already an item`];
        }
        if (declaration.clone === declaration.key) {
            return ['an item cannot be a copy of itself'];
        }
        const previous = this.declared.get(declaration.key);
        if (previous && previous.clone !== declaration.clone && this.ledger.idOf(declaration.key) !== undefined) {
            return [
                `${declaration.key} is a copy of ${previous.clone}; its models cannot change under the players who hold it. Declare a new item.`,
            ];
        }
        const base = this.items[declaration.clone] ?? null;
        return [...declarationProblems(declaration, base), ...equipmentProblems(declaration, base, this.limits()).errors];
    }

    /**
     * Registers (or updates) a declared item. Canon declarations get the ledger's permanent id, given now if the key
     * has none; others keep a permanent id they already have, or get a provisional one.
     * @param stagedFor for a declaration not canon, the players whose staged beats bring it in: only they are sent it.
     * @returns the item, or the problems that kept it out.
     */
    public declare(
        declaration: DynamicItemDeclaration,
        canon: boolean,
        stagedFor: Iterable<string> = [],
    ): { item?: ItemDetails; problems: string[] } {
        const problems = this.problems(declaration);
        if (problems.length) {
            return { problems };
        }
        const id = canon
            ? this.ledger.allocate(declaration.key, id => this.holdsId(id))
            : (this.ledger.idOf(declaration.key) ?? this.provisional.allocate(declaration.key, id => this.holdsId(id)));
        const players = canon ? null : new Set(stagedFor);
        const before = this.stagedFor.get(declaration.key) ?? null;
        const sameAudience = JSON.stringify(before && [...before].sort()) === JSON.stringify(players && [...players].sort());
        if (players) {
            this.stagedFor.set(declaration.key, players);
        } else {
            this.stagedFor.delete(declaration.key);
        }
        const current = this.items[declaration.key];
        if (current?.gameId === id && sameAudience && JSON.stringify(this.declared.get(declaration.key)) === JSON.stringify(declaration)) {
            return { item: current, problems: [] };
        }
        const previousId = current?.gameId;
        if (previousId !== undefined && previousId !== id) {
            delete this.itemIds[previousId];
        }
        const item = resolveDynamicItem(declaration, this.items[declaration.clone], id);
        this.items[declaration.key] = item;
        this.itemIds[id] = declaration.key;
        this.declared.set(declaration.key, declaration);
        for (const listener of this.listeners) {
            listener(item, previousId !== id ? previousId : undefined);
        }
        return { item, problems: [] };
    }

    /**
     * Takes back an item that never became canon (its staged beat was rejected): its key and provisional id stop
     * resolving, so a player holding it keeps it until the next login, when it moves to their unmapped items.
     */
    public withdraw(key: string): void {
        if (!this.declared.has(key) || this.ledger.idOf(key) !== undefined) {
            return;
        }
        const id = this.items[key]?.gameId;
        delete this.items[key];
        if (id !== undefined) {
            delete this.itemIds[id];
        }
        this.declared.delete(key);
        this.stagedFor.delete(key);
    }
}
