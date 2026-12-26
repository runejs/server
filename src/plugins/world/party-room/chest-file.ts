import { randomUUID } from 'crypto';
import { existsSync, renameSync } from 'fs';
import { itemIdentity } from '@engine/config/config-handler';
import { MAX_STACK } from '@engine/world/actor/player/item-amount';
import { loadPlayerSave } from '@engine/world/actor/player/player-data';
import { type SavedItem, type UnmappedItem, fromSavedItems, toSavedItem, toSavedItems } from '@engine/world/actor/player/saved-items';
import { type Item, sameData } from '@engine/world/items/item';
import { stacks } from '@plugins/player/trade/trade';
import { readWorldFile, worldFile, writeWorldFile } from '@plugins/world/world-file';
import { logger } from '@runejs/common';

/**
 * What lies in the Party Drop Chest, which belongs to everybody and outlives the server: a file of the world's, written whole at every
 * change. A thing comes in out of one player's save and goes out into another's, so each move has a number: it is written down where the
 * thing goes before it is struck out where it was, and where both have it the number says which counts.
 */
const FILE = 'party-room.json';
/** Nine by twenty-four, as the window has it. */
export const CHEST_SIZE = 216;

/** What a balloon gave, until it is in somebody's save or gone. */
interface Lying {
    item: SavedItem;
    /** Who it fell for, and then who takes it. */
    player: string;
}

interface ChestFile {
    /** Whose numbers these are: a chest begun anew has others. */
    id: string;
    next: number;
    items: (SavedItem | null)[];
    /** Gifts that are in here and may still be in their giver's save, by number: who gave. */
    given: Record<string, string>;
    lying: Record<string, Lying>;
    /** Items this server does not have, kept as they were until one does. */
    unplaced: SavedItem[];
}

/** What a player's save keeps of the chest, among its metadata. */
export interface GiftMark {
    chest: string;
    number: number;
}
export const TAKEN = 'partyRoomTaken';

const isWhole = (file: Partial<ChestFile>): file is ChestFile =>
    typeof file?.id === 'string' &&
    Number.isInteger(file.next) &&
    Array.isArray(file.items) &&
    Array.isArray(file.unplaced) &&
    [file.given, file.lying].every(each => typeof each === 'object' && each !== null);

const begun = (): ChestFile => ({ id: randomUUID(), next: 1, items: [], given: {}, lying: {}, unplaced: [] });

/**
 * The file as it is, or a new chest where there never was one. One that cannot be read is no empty chest: it is put aside under another
 * name, where nothing writes over it, and said so. Gifts of its time stay with their givers, unsettled, for the new chest has another id.
 */
const readChest = (): ChestFile => {
    try {
        const file = readWorldFile<ChestFile | null>(FILE, null);
        if (file === null && !existsSync(worldFile(FILE))) {
            return begun();
        }
        if (file && isWhole(file)) {
            return file;
        }
        throw new Error('It is not whole.');
    } catch (error) {
        const aside = `party-room.unreadable-${Date.now()}.json`;
        renameSync(worldFile(FILE), worldFile(aside));
        logger.error(`THE PARTY DROP CHEST CANNOT BE READ. What players gave is in ${worldFile(aside)}; the chest begins anew without it.`);
        logger.error(error);
        return begun();
    }
};

export class PartyChest {
    private readonly file = readChest();
    private readonly slots: (Item | null)[];

    public constructor() {
        const unplaced: UnmappedItem[] = [];
        const read = (items: (SavedItem | null)[]): (Item | null)[] => fromSavedItems(items, 'party chest', itemIdentity, unplaced);
        this.slots = Array.from({ length: CHEST_SIZE }, (_, slot) => read([this.file.items[slot] ?? null])[0]);
        // Items a server before this one did not know may be known now; what finds no room waits with them
        const back = read(this.file.unplaced);
        for (const [number, { item, player }] of Object.entries(this.file.lying)) {
            if (!hasTaken(player, { chest: this.file.id, number: Number(number) })) {
                // Ours (PTY-5), not the game's, where what lies on a floor is lost with the server
                back.push(...read([item]));
            }
        }
        this.file.lying = {};
        const noRoom = back.filter(item => item !== null).filter(item => !this.add(item));
        this.file.unplaced = [...unplaced.map(({ saved }) => saved), ...toSavedItems(noRoom, itemIdentity).filter(item => item !== null)];
        if (this.file.unplaced.length > 0) {
            logger.warn(`The Party Drop Chest keeps ${this.file.unplaced.length} items it cannot show.`);
        }
        // Even an empty one: its id is what a gift on its way is asked for, and must be there before the first
        this.write();
    }

    public get id(): string {
        return this.file.id;
    }
    public get items(): readonly (Item | null)[] {
        return this.slots;
    }
    public get count(): number {
        return this.slots.filter(item => item !== null).length;
    }

    /** The number of the next move. */
    public number(): number {
        return this.file.next++;
    }

    /** Which of these there is room for, one after the other. */
    public roomFor(items: Item[]): Item[] {
        const before = this.copy();
        const fitting = items.filter(item => this.add(item));
        this.restore(before);
        return fitting;
    }

    /** Puts a gift in, whole, under its number. False, and nothing changed, when that could not be written. */
    public receive(items: Item[], number: number, giver: string): boolean {
        const before = this.copy();
        if (items.every(item => this.add(item))) {
            this.file.given[number] = giver;
            if (this.write()) {
                return true;
            }
            delete this.file.given[number];
        }
        this.restore(before);
        return false;
    }
    /** Whether the gift that this player's save has under this mark is in here. The name too: a number a stopped server never wrote down is given again. */
    public received({ chest, number }: GiftMark, giver: string): boolean {
        return chest === this.file.id && this.file.given[number] === giver;
    }
    /** The giver's save no longer has the gift: its number has done its work, and so has any older one of theirs. */
    public giftSettled(number: number): void {
        const giver = this.file.given[number];
        if (giver !== undefined) {
            for (const [older, whose] of Object.entries(this.file.given)) {
                if (whose === giver && Number(older) <= number) {
                    delete this.file.given[older];
                }
            }
            this.write();
        }
    }

    /** Takes so many out of a slot for a player to find on the floor. Its number, or null, and nothing changed, when it could not be written. */
    public letFall(slot: number, amount: number, player: string): number | null {
        const item = this.slots[slot];
        if (!item) {
            return null;
        }
        const before = this.copy();
        const number = this.number();
        this.slots[slot] = item.amount > amount ? { ...item, amount: item.amount - amount } : null;
        this.file.lying[number] = { item: toSavedItem({ ...item, amount: Math.min(amount, item.amount) }, itemIdentity), player };
        if (this.write()) {
            return number;
        }
        delete this.file.lying[number];
        this.restore(before);
        return null;
    }
    public isLying(number: number): boolean {
        return this.file.lying[number] !== undefined;
    }
    /** Somebody else than it fell for picks it up, once everybody can see it: from now on their save is asked for it. */
    public goesTo(number: number, player: string): void {
        const lying = this.file.lying[number];
        if (lying && lying.player !== player) {
            lying.player = player;
            this.write();
        }
    }
    /** It is in its finder's save, or nobody took it. */
    public noLongerLies(number: number): void {
        if (this.isLying(number)) {
            delete this.file.lying[number];
            this.write();
        }
    }

    /** Closes the gaps up. */
    public closeUp(): void {
        const items = this.slots.filter(item => item !== null);
        this.restore(Array.from({ length: CHEST_SIZE }, (_, slot) => items[slot] ?? null));
        this.write();
    }

    private add(item: Item): boolean {
        if (stacks(item.itemId)) {
            const at = this.slots.findIndex(held => held?.itemId === item.itemId && sameData(held.data, item.data));
            const held = this.slots[at];
            if (held) {
                if (MAX_STACK - held.amount < item.amount) {
                    return false;
                }
                this.slots[at] = { ...held, amount: held.amount + item.amount };
                return true;
            }
        }
        const free = this.slots.indexOf(null);
        if (free === -1) {
            return false;
        }
        this.slots[free] = { ...item };
        return true;
    }

    private copy(): (Item | null)[] {
        return [...this.slots];
    }
    private restore(slots: (Item | null)[]): void {
        this.slots.splice(0, CHEST_SIZE, ...slots);
    }

    private write(): boolean {
        try {
            writeWorldFile(FILE, { ...this.file, items: toSavedItems(this.slots, itemIdentity) });
            return true;
        } catch (error) {
            logger.error('The Party Drop Chest could not be written.');
            logger.error(error);
            return false;
        }
    }
}

export const isMark = (one: GiftMark, other: GiftMark): boolean => one.chest === other.chest && one.number === other.number;
/** Whether what lay there under this number is in the player's save. */
const hasTaken = (username: string, mark: GiftMark): boolean =>
    ((loadPlayerSave(username)?.savedMetadata?.[TAKEN] as GiftMark[] | undefined) ?? []).some(taken => isMark(taken, mark));
