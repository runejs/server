import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { isDying } from '@plugins/combat/core/combat-state';
import type { Observation } from '../clock';
import type { PlayerChannel } from '../player';
import type { Scene } from '../scene';
import { readJournal, talkThrough } from '../talk';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';
import type { Transcript } from './transcript';
import { walkOnFoot } from './walk-on-foot';

/** A piece of scenery by its id and its tile. */
export type Thing = { id: number; at: { x: number; y: number } };

/** Ticks from the blow that took an NPC's last hitpoints to the first of each of these seen after it. */
export const sinceTheLastBlow = (seen: Observation[], npcId: number, ...comes: ((each: Observation) => boolean)[]): number[] => {
    const blow = seen.findIndex(each => each.type === 'npc.hit' && each.id === npcId && each.hitpoints === 0);
    return comes.map(come => (seen.slice(blow + 1).find(come)?.tick ?? Number.NaN) - seen[blow].tick);
};

const INVENTORY_TAB = 3;

/** What a quest's scene does over and over: walk, click, talk, listen, fight and read, all as a player does them in the client. */
export const questOnFoot = (
    play: () => { scene: Scene; player: PlayerChannel; time: Lockstep; read?: Transcript },
    quest: { id: string; name: string },
) => {
    const server = () => play().scene.world.findPlayer(play().scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const progress = () => server().getQuest(quest.id);
    const stage = () => progress().progress;
    const held = (key: string) => server().inventory.amount(id(key));
    const at = () => [server().position.x, server().position.y, server().position.level];
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));
    /** The messages of the ticks until this comes true. */
    const until = async (come: () => boolean, ticks = 30): Promise<string[]> => {
        const said: string[] = [];
        for (let tick = 0; tick < ticks && !come(); tick++) {
            said.push(...messages((await play().time.advance(1)).observations));
        }
        expect({ come: come(), at: at(), said }).toEqual({ come: true, at: at(), said });
        return said;
    };
    /** The messages up to this one, which has to come. */
    const hear = async (line: string, ticks = 30): Promise<string[]> => {
        const said: string[] = [];
        for (let tick = 0; tick < ticks && !said.includes(line); tick++) {
            said.push(...messages((await play().time.advance(1)).observations));
        }
        expect(said).toContain(line);
        return said;
    };
    const walk = async (...landmarks: { x: number; y: number }[]) => {
        for (const landmark of landmarks) {
            await walkOnFoot(play().player, play().time, landmark, 1);
        }
    };
    const find = async ({ id: number, at: tile }: Thing) =>
        (await play().player.look(14)).entities.find(
            seen => seen.type === 'object' && seen.id === number && seen.at.x === tile.x && seen.at.y === tile.y,
        );
    const use = async (thing: Thing, option: string) => {
        const found = await find(thing);
        if (!found) {
            throw new Error(`No ${thing.id} at ${thing.at.x},${thing.at.y} is seen from ${at()}.`);
        }
        await clickInView(play().player, play().time, found.ref, option);
    };
    /** Uses an item on an object or an NPC, as a player does: Use on the item, then the Use row of the other. */
    const useItemOn = async (key: string, name: string, find: () => Promise<{ ref: string } | undefined>) => {
        await play().player.openTab(INVENTORY_TAB);
        await play().time.advance(1);
        for (let tries = 0; tries < 24; tries++) {
            await play().player.click(`item:${server().inventory.findIndex(id(key))}`, 'Use');
            await play().time.advance(1);
            const target = await find();
            const menu = target
                ? await play()
                      .player.menuFor(target.ref)
                      .catch(() => null)
                : null;
            const row = menu?.menu.find(each => each.option.startsWith('Use'));
            if (target && row) {
                await play().player.click(target.ref, row.option);
                return;
            }
            await play().player.camera('left', 20);
            await play().time.advance(2);
        }
        throw new Error(`${key} is never offered for ${name}.`);
    };
    const useOnThing = (key: string, thing: Thing) => useItemOn(key, `${thing.id}`, () => find(thing));
    const npcSeen = async (name: string) => (await play().player.look(12)).entities.find(seen => seen.type === 'npc' && seen.name === name);
    /** What the client's menu reads at an NPC of this name, or of this id, the camera turned until it is in view. */
    const rowsOf = async (npc: string | number): Promise<string> => {
        for (let turn = 0; turn < 18; turn++) {
            const seen = (await play().player.look(14)).entities.find(
                each => each.type === 'npc' && (each.name === npc || each.id === npc),
            );
            const menu =
                seen &&
                (await play()
                    .player.menuFor(seen.ref)
                    .catch(() => undefined));
            if (menu) {
                return menu.menu.map(row => row.text).join();
            }
            await play().player.camera('left', 20);
            await play().time.advance(1);
        }
        throw new Error(`${npc} is never in view from ${at()}.`);
    };
    /** Clicks an NPC of this name; with `which`, only one of this key, or the one of this world index. */
    const clickNpc = async (name: string, option: string, which?: string | number) => {
        for (let tries = 0; tries < 24; tries++) {
            const npc = (await play().player.look(12)).entities.find(
                seen =>
                    seen.type === 'npc' &&
                    seen.name === name &&
                    (which === undefined ||
                        which === seen.index ||
                        play().scene.world.npcList.some(each => each?.worldIndex === seen.index && each.key === which)),
            );
            const menu = npc
                ? await play()
                      .player.menuFor(npc.ref)
                      .catch(() => null)
                : null;
            if (npc && menu?.menu.some(row => row.option.startsWith(option))) {
                await play().player.click(npc.ref, option);
                return;
            }
            if (npc && !menu) {
                await play().player.camera('left', 20);
            }
            // Strolled off so far that no turn of the camera has them in the picture: over to them, as a player goes
            if (npc && !menu && tries % 8 === 7) {
                await walk({ x: npc.at.x, y: npc.at.y }).catch(() => undefined);
            }
            await play().time.advance(2);
        }
        throw new Error(`${name} never came within the player's reach for ${option}, seen from ${at()}.`);
    };
    const said = async (choices: string[] = []) => {
        const text = await talkThrough(play().player, play().time, choices, 400);
        play().read?.add(text);
        return text;
    };
    const talkTo = async (name: string, choices: string[] = []) => {
        await clickNpc(name, 'Talk-to');
        return said(choices);
    };
    const journal = async (): Promise<string> => {
        server().interfaceState.closeAllSlots();
        await play().time.advance(1);
        const read = await readJournal(play().player, play().time, quest.name);
        expect(read.clipped).toEqual([]);
        server().interfaceState.closeAllSlots();
        await play().time.advance(1);
        return read.text;
    };
    const screen = async () => {
        const { interfaces, widgets } = await play().player.interfaces();
        const text = (widgets.screen ?? []).filter(widget => widget.visible && widget.text).map(widget => widget.text!);
        return { id: interfaces.screen, text };
    };
    /** Fights the nearest one of these on the player's floor until it is dead, clicking again now and then as a player does. What the client saw of it. */
    const kill = async (name: string, key: string): Promise<Observation[]> => {
        const seen: Observation[] = [];
        const { x, y, level } = server().position;
        const away = (npc: Npc) => Math.max(Math.abs(npc.position.x - x), Math.abs(npc.position.y - y));
        const [prey] = play()
            .scene.world.npcList.filter(npc => npc?.key === key && npc.exists && npc.position.level === level)
            .sort((one, other) => away(one) - away(other));
        for (let tick = 0; tick < 400 && prey.exists; tick++) {
            if (isDying(server())) {
                const blows = seen.filter(each => each.type === 'self.hit').map(each => each.damage);
                throw new Error(`The player falls to the ${name}, or to whoever else is about, struck for ${blows.join(', ')}.`);
            }
            // Not once it is falling: that click would be played after it is gone, and close whatever its death has opened
            if (tick % 20 === 0 && !isDying(prey)) {
                await clickNpc(name, 'Attack', prey.worldIndex).catch(() => undefined);
            }
            seen.push(...(await play().time.advance(1)).observations);
        }
        expect(prey.exists).toBe(false);
        seen.push(...(await play().time.advance(1)).observations);
        return seen;
    };

    return {
        server,
        id,
        quest: progress,
        stage,
        held,
        at,
        messages,
        until,
        hear,
        walk,
        find,
        use,
        useItemOn,
        useOnThing,
        npcSeen,
        rowsOf,
        clickNpc,
        said,
        talkTo,
        journal,
        screen,
        kill,
    };
};
