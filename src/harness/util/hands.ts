import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { Observation } from '../clock';
import type { MenuRow, PlayerChannel } from '../player';
import type { Scene } from '../scene';
import { talkThrough } from '../talk';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';

type Tile = { x: number; y: number };

const INVENTORY_TAB = 3;
/** The shop's stock, on the screen. */
const SHOP_STOCK = (300 << 16) | 75;
/** From one place of a shop's stock to the next, and the middle of the picture in it, in the client's dots. */
const PLACE = 47;
const MIDDLE_OF_PICTURE = 16;
/** Longer than any talk. */
const TALK_TICKS = 300;
/** How far off somebody may stand, and how long to wait until they are in the mouse's reach: they wander. */
const IN_SIGHT = 12;
const WAITS = 20;

/** Which player's hands: the scene's first unless told otherwise. */
export interface Whose {
    username?: string;
    /** The client's place in the scene. */
    client?: number;
}

/**
 * One player's hands and eyes, for the scenes that hold a quest to a list of what must be seen: they act by clicks alone, by the names on the
 * screen, and what comes of it is read off the client: its chat, its boxes and its pack.
 */
export const handsOf = (scene: Scene, player: PlayerChannel, time: Lockstep, { username = scene.username, client = 0 }: Whose = {}) => {
    const self = (): Player => scene.world.findPlayer(username)!;
    /** The lines this client's chat has been sent, and what those around have called, until they are taken out. */
    const chat: string[] = [];
    const shouts: string[] = [];
    /** The ticks this player was struck in. */
    const struck: number[] = [];
    const hear = (observations: Observation[] = []): void => {
        for (const { type, tick, message, text } of observations as (Observation & { message?: unknown; text?: unknown })[]) {
            if (type === 'message.ReceiveChatboxMessage') {
                chat.push(String(message));
            } else if (type === 'npc.chat') {
                shouts.push(String(text));
            } else if (type === 'self.hit') {
                struck.push(tick);
            }
        }
    };
    const advance = time.advance.bind(time);
    // Tick by tick, as the clock keeps only its last step's observations of the second client
    time.advance = async (ticks = 1) => {
        const observations: Observation[] = [];
        let tick = time.tick;
        for (let passed = 0; passed < ticks; passed++) {
            const now = await advance(1);
            hear(client === 0 ? now.observations : time.lastObservations[client]);
            observations.push(...now.observations);
            tick = now.tick;
        }
        return { tick, observations };
    };

    const has = async (key: string): Promise<number> =>
        (await player.look(0)).inventory.filter(({ id }) => id === gameId(key)).reduce((sum, { amount }) => sum + amount, 0);

    /** Somebody by their name, turning the camera and waiting until the option is under the mouse. */
    const reach = async (name: string, option: string): Promise<{ ref: string; row: MenuRow }> => {
        for (let tries = 0; tries < WAITS; tries++) {
            for (const npc of (await player.look(IN_SIGHT)).entities.filter(seen => seen.type === 'npc' && seen.name === name)) {
                const menu = await player.menuFor(npc.ref).catch(() => null);
                const row = menu?.menu.find(each => each.option.startsWith(option));
                if (row) {
                    return { ref: npc.ref, row };
                }
            }
            await player.camera('left', 20);
            await time.advance(2);
        }
        throw new Error(`${name} never came within ${username}'s reach for ${option}.`);
    };

    /** Plays through what is said, and fails when an answer that was to be given was never offered. */
    const hearOut = async (answers: string[] = [], ticks = TALK_TICKS): Promise<string> => {
        const said = await talkThrough(player, time, answers, ticks);
        await time.advance(1);
        const missing = answers.filter(answer => !said.includes(answer));
        if (missing.length) {
            throw new Error(`Never offered: ${JSON.stringify(missing)}. It said: ${said}`);
        }
        return said;
    };

    const starts = async (name: string, option: string): Promise<void> => {
        const { ref, row } = await reach(name, option);
        await player.click(ref, row.option);
    };

    const thingAt = async (name: string, { x, y }: Tile): Promise<string> => {
        const thing = (await player.look(IN_SIGHT)).entities.find(
            seen => seen.type === 'object' && seen.name === name && seen.at.x === x && seen.at.y === y,
        );
        if (!thing) {
            throw new Error(`No ${name} at ${x},${y}.`);
        }
        return thing.ref;
    };

    const slotOf = async (key: string): Promise<string> => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        const item = (await player.look(0)).inventory.find(({ id }) => id === gameId(key));
        if (!item) {
            throw new Error(`There is no ${key} in the pack.`);
        }
        return item.ref;
    };
    const pick = async (key: string): Promise<void> => {
        await player.click(await slotOf(key), 'Use');
        await time.advance(1);
    };

    return {
        self,
        chat,
        shouts,
        struck,
        has,
        hearOut,
        /** Clicks an option on somebody, and no more. */
        starts,
        /** Talks to somebody to the end, with these answers; returns all that was said. */
        talkTo: async (name: string, answers: string[] = []): Promise<string> => {
            await starts(name, 'Talk-to');
            return hearOut(answers);
        },
        /** Somebody's menu as the client draws it. */
        menuOf: async (name: string): Promise<string[]> =>
            (await player.menuFor((await reach(name, 'Examine')).ref)).menu.map(({ text }) => text),
        /** Clicks an option on something that stands on a tile, and lets a walk to it pass. */
        at: async (name: string, where: Tile, option: string, ticks = 0): Promise<void> => {
            await clickInView(player, time, await thingAt(name, where), option);
            await time.advance(ticks);
        },
        /** Uses an item from the pack on something, and on somebody. */
        useAt: async (key: string, name: string, where: Tile, option: string): Promise<void> => {
            // Under the mouse first, as anything else the client does in between drops the pick
            const thing = await thingAt(name, where);
            for (let turns = 0; turns < WAITS; turns++) {
                if ((await player.menuFor(thing).catch(() => null))?.options.includes(option)) {
                    break;
                }
                await player.camera('left', 20);
                await time.advance(1);
            }
            await pick(key);
            const row = (await player.menuFor(thing)).menu.find(each => each.option.startsWith('Use'))!;
            await player.click(thing, row.option);
        },
        useOn: async (key: string, name: string): Promise<void> => {
            await reach(name, 'Examine');
            await pick(key);
            const { ref, row } = await reach(name, 'Use');
            await player.click(ref, row.option);
        },
        /** An item's own option in the pack; its first, a left click, unless one is named. */
        item: async (key: string, option?: string): Promise<void> => {
            const slot = await slotOf(key);
            await player.click(slot, option ?? (await player.menuFor(slot)).menu[0].option);
            await time.advance(2);
        },
        /** Trades with a shopkeeper and buys one of a thing by its row in the stock's menu. */
        buys: async (keeper: string, key: string): Promise<void> => {
            await starts(keeper, 'Trade');
            const stock = async () => ((await player.interfaces()).widgets.screen ?? []).find(({ id }) => id === SHOP_STOCK);
            for (let tick = 0; tick < WAITS && !(await stock())?.items?.length; tick++) {
                await time.advance(1);
            }
            const shown = await stock();
            const item = shown?.items?.find(({ id }) => id === gameId(key));
            if (!shown || !item) {
                throw new Error(`${keeper} has no ${key} for sale.`);
            }
            // Its width and height are in places, a picture and the gap after it each
            for (let place = 0; place < shown.width * shown.height; place++) {
                const x = shown.x + (place % shown.width) * PLACE + MIDDLE_OF_PICTURE;
                const y = shown.y + Math.floor(place / shown.width) * PLACE + MIDDLE_OF_PICTURE;
                const { menu } = await player.menuAt(x, y);
                const buy = menu.find(({ option, target }) => option === 'Buy 1' && target.includes(item.name!));
                if (buy) {
                    await player.menuPick(x, y, buy.option);
                    await time.advance(2);
                    self().interfaceState.closeAllSlots();
                    await time.advance(1);
                    return;
                }
            }
            throw new Error(`Nowhere on ${keeper}'s stock does the client offer to buy ${item.name}.`);
        },
        /** Waits until the client's chat has this line. */
        reads: async (line: string, ticks = 20): Promise<void> => {
            for (let tick = 0; tick < ticks && !chat.includes(line); tick++) {
                await time.advance(1);
            }
            if (!chat.includes(line)) {
                throw new Error(`Never in the chat: "${line}". It has ${JSON.stringify(chat.slice(-8))}`);
            }
        },
        /** The scene's own hand, between one row of a list and the next: somewhere else, and with more in the pack. */
        put: async ({ x, y, level = 0 }: Tile & { level?: number }): Promise<void> => {
            self().interfaceState.closeAllSlots();
            self().teleport(new Position(x, y, level));
            await time.advance(3);
        },
        give: async (key: string, amount = 1): Promise<void> => {
            for (let given = 0; given < amount; given++) {
                self().giveItem(key);
            }
            await time.advance(1);
        },
    };
};

export type Hands = ReturnType<typeof handsOf>;
