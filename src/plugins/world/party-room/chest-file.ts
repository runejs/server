import { randomUUID } from 'crypto';
import { itemIdentity } from '@engine/config/config-handler';
import { MAX_STACK } from '@engine/world/actor/player/item-amount';
import { loadPlayerSave } from '@engine/world/actor/player/player-data';
import { type SavedItem, type UnmappedItem, fromSavedItems, toSavedItem, toSavedItems } from '@engine/world/actor/player/saved-items';
import type { Item } from '@engine/world/items/item';
import { sameData } from '@engine/world/items/item';
import { isKept, keepWithSaves } from '@engine/world/kept-files';
import { stacks } from '@plugins/player/trade/trade';
import { logger } from '@runejs/common';

/**
 * What lies in the Party Drop Chest, which belongs to everybody and outlives the server: a file of the world's that is written in the round of everybody's
 * saves (kept-files.ts). So a thing goes in and out of it in memory alone: every round has it with a player or in here, and in one of the two.
 */
const FILE = 'party-room.json';
/** Nine by twenty-four, as the window has it. */
export const CHEST_SIZE = 216;

/** What fell out of the chest, until somebody has it or it is gone. */
interface Lying {
    item: SavedItem;
    /** Who it fell for. */
    player: string;
}

interface ChestFile {
    id: string;
    next: number;
    items: (SavedItem | null)[];
    /** Gifts of the server before this way, which may still be in their giver's save, by number: who gave. */
    given: Record<string, string>;
    lying: Record<string, Lying>;
    /** Items this server does not have, kept as they were until one does. */
    unplaced: SavedItem[];
}

/** What the server before this way wrote into a player's save of the chest: whose number, and which. */
export interface GiftMark {
    chest: string;
    number: number;
}
export const TAKEN = 'partyRoomTaken';

const isWhole = (file: Partial<ChestFile> | null): file is ChestFile =>
    typeof file?.id === 'string' &&
    Number.isInteger(file.next) &&
    Array.isArray(file.items) &&
    Array.isArray(file.unplaced) &&
    [file.given, file.lying].every(each => typeof each === 'object' && each !== null);

const readChest = (content: string | null): ChestFile => {
    if (content === null) {
        return { id: randomUUID(), next: 1, items: [], given: {}, lying: {}, unplaced: [] };
    }
    const file = JSON.parse(content) as Partial<ChestFile> | null;
    if (!isWhole(file)) {
        throw new Error('The Party Drop Chest is not whole.');
    }
    return file;
};

/** Whether what lay there under this number is in the player's save, by the mark the server before this way left in it. */
const hasTaken = (username: string, { chest, number }: GiftMark): boolean =>
    ((loadPlayerSave(username)?.savedMetadata?.[TAKEN] as GiftMark[] | undefined) ?? []).some(
        taken => taken.chest === chest && taken.number === number,
    );

export class PartyChest {
    private readonly file: ChestFile;
    private readonly slots: (Item | null)[];

    /** @param content What its file has, or null for a new one. Throws when it is not a chest. */
    public constructor(content: string | null) {
        this.file = readChest(content);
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

    /** As its file is to have it. */
    public written(): string {
        return `${JSON.stringify({ ...this.file, items: toSavedItems(this.slots, itemIdentity) }, null, 4)}\n`;
    }

    /** Puts in what there is room for, one after the other, and tells which of them it was. */
    public takesIn(items: Item[]): Item[] {
        return items.filter(item => this.add(item));
    }

    /** Takes so many out of a slot for a player to find on the floor. Their number there, or null where the slot is empty. */
    public letFall(slot: number, amount: number, player: string): number | null {
        const item = this.slots[slot];
        if (!item) {
            return null;
        }
        const number = this.file.next++;
        this.slots[slot] = item.amount > amount ? { ...item, amount: item.amount - amount } : null;
        this.file.lying[number] = { item: toSavedItem({ ...item, amount: Math.min(amount, item.amount) }, itemIdentity), player };
        return number;
    }
    /** Somebody has it, or it is gone. */
    public noLongerLies(number: number): void {
        delete this.file.lying[number];
    }

    /** Whether the gift that this player's save has under this mark is in here, by the server before this way. */
    public received({ chest, number }: GiftMark, giver: string): boolean {
        return chest === this.file.id && this.file.given[number] === giver;
    }
    /** Their save no longer asks for it. */
    public giftSettled({ number }: GiftMark): void {
        delete this.file.given[number];
    }

    /** Closes the gaps up. */
    public closeUp(): void {
        const items = this.slots.filter(item => item !== null);
        this.slots.splice(0, CHEST_SIZE, ...Array.from({ length: CHEST_SIZE }, (_, slot) => items[slot] ?? null));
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
}

/** The chest of the world that runs, as its file has it. One that cannot be read is an empty one that is not kept: nothing goes in or out ({@link isChestKept}). */
export const openChest = (): PartyChest => {
    let chest = new PartyChest(null);
    keepWithSaves(FILE, {
        read: content => {
            chest = new PartyChest(content);
        },
        write: () => chest.written(),
    });
    return chest;
};

/** Whether what goes in or out now is in the next round: only then may anything. */
export const isChestKept = (): boolean => isKept(FILE);
