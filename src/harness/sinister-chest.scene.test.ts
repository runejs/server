import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { curePoison, poisonOf } from '@plugins/combat/core/poison';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { atFeet, fillPack } from './util/full-pack';
import { SentToPlayer } from './util/sent';

/**
 * The sinister chest in Yanille's Agility Dungeon through the client: locked without its key, and with it the gas, the poison and
 * nine herbs, tick by tick as Lost City 377's agility_dungeon.rs2 and a film of July 2014 (A4crb0CaneU) have them.
 */
const CHEST = 377;
const OPEN_CHEST = 3368;
const HERBS = ['harralander', 'harralander', 'ranarr', 'ranarr', 'ranarr', 'irit', 'avantoe', 'kwuarm', 'torstol'].map(
    herb => `rs:grimy_${herb}`,
);
const UNLOCKED = 'you unlock the chest with your key...';

describe('the sinister chest', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let sent: SentToPlayer;
    let chest: { ref: string; at: { x: number; y: number } };

    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.flatMap(item => (item ? [item.itemId] : []));

    /** The chat and what the client is sent, by ticks from the first line on. */
    const watch = async (ticks: number) => {
        const lines: [tick: number, text: string][] = [];
        const start = scene.world.currentTick;
        for (let tick = 0; tick < ticks; tick++) {
            for (const seen of (await time.advance(1)).observations) {
                if (seen.type === 'message.ReceiveChatboxMessage') {
                    // The tick that has just been
                    lines.push([scene.world.currentTick - 1, String((seen as { message?: unknown }).message)]);
                }
            }
        }
        const first = lines[0]?.[0] ?? start;
        const at = <T extends { tick: number }>(list: T[]) =>
            list.filter(({ tick }) => tick >= start).map(one => ({ ...one, tick: one.tick - first }));
        return {
            lines: lines.map(([tick, text]) => [tick - first, text]),
            sounds: at(sent.sounds).map(({ tick, id }) => [tick, id]),
            lid: at(sent.locs)
                .filter(({ x, y, kind }) => kind === 'set' && x === chest.at.x && y === chest.at.y)
                .map(({ tick, id }) => [tick, id]),
        };
    };
    const useKey = async (ticks = 14) => {
        // The client is told of the key
        await time.advance(1);
        const slot = self().inventory.findIndex(gameId('rs:sinister_key'));
        await player.click(`item:${slot}`, 'Use');
        const use = (await player.menuFor(chest.ref)).menu.find(({ option }) => option.startsWith('Use'))!;
        await player.click(chest.ref, use.option);
        return watch(ticks);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 993 });
        // Too strong for the skeletons to bother with
        const skills = { attack: 99, strength: 99, defence: 99, hitpoints: 99 };
        scene.placePlayer({ at: { x: 2561, y: 9505 }, skills });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        await player.openTab(3);
        sent = new SentToPlayer(self(), scene.world);
        chest = (await player.look(8)).entities.find(({ type, id }) => type === 'object' && id === CHEST) as typeof chest;
        self().teleport(new Position(chest.at.x, chest.at.y - 1, 0));
        await time.advance(3);
    }, 240_000);
    afterAll(() => scene.destroy());
    beforeEach(async () => {
        self().inventory.clear();
        curePoison(self());
        await time.advance(2);
    });

    it('is locked, and says so', async () => {
        await player.click(chest.ref, 'Open');
        const { lines, sounds } = await watch(4);
        expect(lines).toEqual([[0, 'The chest is locked.']]);
        expect(sounds).toEqual([[0, soundId('rs:sound/locked')]]);
    });

    it('gives nine herbs for the key, and poison, four ticks on', async () => {
        self().giveItem(gameId('rs:sinister_key'));
        const { lines, sounds, lid } = await useKey();
        expect(lines).toEqual([
            [0, UNLOCKED],
            [4, 'A foul gas seeps from the chest'],
            [4, 'You have been poisoned!'],
            [4, 'You find a lot of herbs in the chest...'],
        ]);
        expect(sounds).toEqual([[4, soundId('rs:sound/gas_hiss')]]);
        // Up for four ticks, as the film has it
        expect(lid).toEqual([
            [4, OPEN_CHEST],
            [8, CHEST],
        ]);
        expect(held()).toEqual(HERBS.map(gameId));
        expect(poisonOf(self())).toBe(27);
    });

    it('spares whoever has drunk an antidote', async () => {
        self().giveItem(gameId('rs:sinister_key'));
        curePoison(self(), 5);
        expect((await useKey()).lines).toEqual([
            [0, UNLOCKED],
            [4, 'A foul gas seeps from the chest'],
            [4, 'Luckily your poison antidote saves you from harm.'],
            [4, 'You find a lot of herbs in the chest...'],
        ]);
        expect(poisonOf(self())).toBeLessThan(0);
    });

    it('lays at the feet what a full pack has no room for: all but the first, in the place of the key', async () => {
        fillPack(self(), { 'rs:sinister_key': 1 });
        await useKey();
        expect(held().filter(id => id !== gameId('rs:jug'))).toEqual([gameId(HERBS[0])]);
        expect([...new Set(HERBS)].map(key => atFeet(self(), key))).toEqual([1, 3, 1, 1, 1, 1]);
        expect(held()).not.toContain(gameId('rs:sinister_key'));
    });
});
