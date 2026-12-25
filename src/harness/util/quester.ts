import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import type { Observation } from '../clock';
import type { PlayerChannel } from '../player';
import type { Scene } from '../scene';
import { talkThrough } from '../talk';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';

type Tile = { x: number; y: number; level?: number };

/** What the scenes of quests have their player do, by clicks: talk, use a thing on something, open and take; and what they are told. */
export const quester = (scene: Scene, player: PlayerChannel, time: Lockstep) => {
    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const give = (items: Record<string, number>): void => {
        for (const [key, amount] of Object.entries(items)) {
            const piles = findItem(key)!.stackable ? [amount] : Array<number>(amount).fill(1);
            piles.forEach(pile => me().inventory.add({ itemId: gameId(key), amount: pile }));
        }
    };
    const goTo = async ({ x, y, level = 0 }: Tile): Promise<void> => {
        me().interfaceState.closeAllSlots();
        me().teleport(new Position(x, y, level));
        await time.advance(3);
    };
    /** The nearest of a kind that the player can see. */
    const near = (key: string): Npc => {
        const { position } = me();
        const [found] = scene.world.npcList
            .filter((npc): npc is Npc => !!npc?.exists && npc.key === key && !isDying(npc) && npc.visibleTo(me()))
            .sort((one, other) => one.position.distanceBetween(position) - other.position.distanceBetween(position));
        if (!found) {
            throw new Error(`Nobody called ${key} is about.`);
        }
        return found;
    };
    const lines = (seen: Observation[]): string[] =>
        seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));
    /** Lets the world go on until it is so, or the ticks run out. */
    const until = async (done: () => boolean, ticks = 30): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        return seen;
    };
    /** The lines in the chatbox over so many ticks. */
    const told = async (ticks: number): Promise<string[]> => lines((await time.advance(ticks)).observations);
    /** Talks to somebody, choosing these, and gives all that was on the screen, choices not taken among it. */
    const talksTo = async (key: string, choices: string[] = [], option = 'Talk-to'): Promise<string> => {
        await clickInView(player, time, `npc:${near(key).worldIndex}`, option);
        const said = await talkThrough(player, time, choices, 300);
        await time.advance(1);
        return said;
    };
    const clicks = (id: number, { x, y }: Tile, option: string): Promise<void> =>
        clickInView(player, time, `object:${id}@${x},${y}`, option);
    const clicksItem = async (key: string, option: string): Promise<void> => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${me().inventory.findIndex(gameId(key))}`, option);
    };
    const uses = async (key: string, ref: string): Promise<void> => {
        await clicksItem(key, 'Use');
        await time.advance(1);
        for (let turned = 0; turned < 20; turned++) {
            const menu = await player.menuFor(ref).catch(() => null);
            const use = menu?.menu.find(({ option }) => option.startsWith('Use'));
            if (use) {
                await player.click(ref, use.option);
                return;
            }
            await player.camera('left', 20);
            await time.advance(1);
        }
        throw new Error(`${key} is not to be used on ${ref} from any side.`);
    };
    const lies = async (key: string): Promise<boolean> => (await player.look(6)).groundItems.some(({ id }) => id === gameId(key));

    return { me, held, give, goTo, near, until, told, talksTo, clicks, clicksItem, uses, lies };
};
