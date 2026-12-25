import { gameId } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { bringEvent, eventOver, eventWith } from '@plugins/random-events/core/events';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { fillPack } from './util/full-pack';
import { leaveRoom } from './util/leave-room';

/**
 * The random events of members' skills (plans/server/review/random-events.md, part 11): the strange plant picked and left alone, the gas
 * in a chest, Dr Jekyll with a herb, without one and ignored, and the pillory with a wrong key.
 */
const FIELD = new Position(3222, 3218, 0);
const PILLORY = 189;
const GASSED_CHEST = 2141;
/** The ten-coin chest of East Ardougne. */
const CHEST = { id: 2566, x: 2673, y: 3307 };

describe("a member's random event", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const visitors = (prefix: string): Npc[] =>
        scene.world.npcList.filter(npc => npc?.exists && npc.scripted && npc.key.startsWith(prefix));
    const lines = (seen: Observation[]): string[] => seen.filter(o => o.type === 'npc.chat').map(o => String(o.text));
    const until = async (done: () => boolean, ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(done()).toBe(true);
        return seen;
    };
    const clickNpc = async (npc: Npc, option: string): Promise<void> => {
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2222 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 90, attack: 60, strength: 60, defence: 60, thieving: 50 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
    }, 300_000);

    beforeEach(async () => {
        await leaveRoom(me(), time);
        for (const prefix of ['rs:strange_plant', 'rs:dr_jekyll', 'rs:mr_hyde']) {
            visitors(prefix).forEach(npc => npc.despawn());
        }
        eventOver(me());
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        await time.advance(10);
        me().teleport(FIELD.copy());
        setHitpoints(me(), 90);
        await time.advance(2);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is a strange plant, whose fruit is picked when it is ripe', async () => {
        expect(bringEvent(me(), 'strange plant')).toBe(true);
        await time.advance(5);
        const [plant] = visitors('rs:strange_plant');
        const said = jest.spyOn(me(), 'sendMessage');
        await clickNpc(plant, 'Pick');
        await time.advance(2);
        expect(said).toHaveBeenCalledWith("The fruit isn't ready to be picked yet...");
        await time.advance(45);
        await clickNpc(plant, 'Pick');
        await until(() => held('rs:strange_fruit') === 1, 5);
        expect(said).toHaveBeenCalledWith('You pick the fruit from the plant.');
        said.mockRestore();
        await time.advance(26);
        expect([plant.exists, eventWith(me())]).toEqual([false, undefined]);
    }, 200_000);

    it('is one that sets upon whoever leaves it alone, and withers when they run', async () => {
        bringEvent(me(), 'strange plant');
        await time.advance(5);
        const [plant] = visitors('rs:strange_plant');
        await until(() => plant.key === 'rs:strange_plant:408', 110);
        await until(() => combatStateOf(plant).target === me(), 5);
        me().teleport(new Position(3222, 3250, 0));
        await until(() => !plant.exists, 60);
        expect(eventWith(me())).toBeUndefined();
    }, 200_000);

    it('is gas in a chest, which hurts until one gets away', async () => {
        me().teleport(new Position(CHEST.x, CHEST.y - 1, 0));
        await time.advance(3);
        const { object } = scene.world.findObjectAtLocation(me(), CHEST.id, new Position(CHEST.x, CHEST.y, 0));
        const forced = jest.spyOn(me(), 'forceChat');
        expect(bringEvent(me(), 'poison gas', { work: 'chests', object: object! })).toBe(true);
        await until(() => forced.mock.calls.length > 0, 12);
        expect(forced).toHaveBeenCalledWith('I better run!');
        forced.mockRestore();
        await time.advance(2);
        expect(scene.world.findObjectAtLocation(me(), GASSED_CHEST, new Position(CHEST.x, CHEST.y, 0)).object).not.toBeNull();
        const seen = (await time.advance(12)).observations.filter(o => o.type === 'self.hit').map(o => Number(o.damage));
        expect(seen.length).toBeGreaterThanOrEqual(2);
        expect(seen.every(damage => damage === 2 || damage === 3)).toBe(true);
        me().teleport(FIELD.copy());
        await time.advance(3);
        const left = hitpointsOf(me());
        await time.advance(12);
        expect(hitpointsOf(me())).toBeGreaterThanOrEqual(left);
        expect(eventWith(me())).toBeUndefined();
    }, 200_000);

    it.each([
        ['the best of their herbs', ['rs:guam_leaf', 'rs:avantoe'], 'avantoe', 'Here you are', 'rs:super_attack_4', ['rs:guam_leaf']],
        ['nothing they want to keep', ['rs:guam_leaf'], 'guam leaf', 'No, I need it', 'rs:strength_potion_2', ['rs:guam_leaf']],
        ['nothing, having nothing', [], 'guam leaf', undefined, 'rs:strength_potion_2', []],
    ] as [string, string[], string, string | undefined, string, string[]][])(
        'is Dr Jekyll, who is given %s',
        async (_, herbs, wanted, answer, potion, kept) => {
            herbs.forEach(herb => me().giveItem(gameId(herb)));
            expect(bringEvent(me(), 'dr jekyll')).toBe(true);
            expect(lines((await time.advance(3)).observations)).toEqual(['Excuse me, Harness, could you help me?']);
            await clickNpc(visitors('rs:dr_jekyll')[0], 'Talk-to');
            await talk.until(`I've run out of ${wanted}`, 10);
            await talk.answer('Click here to continue');
            if (answer) {
                await talk.answer(answer);
            }
            await talk.through([]);
            expect(held(potion)).toBe(1);
            expect(me().inventory.items.filter(Boolean)).toHaveLength(kept.length + 1);
            expect(kept.every(herb => held(herb) === 1)).toBe(true);
            await time.advance(8);
            expect([visitors('rs:dr_jekyll').length, eventWith(me())]).toEqual([0, undefined]);
        },
        200_000,
    );

    it('is Mr Hyde for one who ignores him, with a potion on him', async () => {
        bringEvent(me(), 'dr jekyll');
        await time.advance(2);
        const [jekyll] = visitors('rs:dr_jekyll');
        await until(() => jekyll.key.startsWith('rs:mr_hyde'), 60);
        await until(() => combatStateOf(jekyll).target === me(), 5);
        const drops = jest.spyOn(jekyll.instance, 'spawnWorldItem');
        dealDamage(jekyll, { source: me(), damage: 500 });
        await until(() => !jekyll.exists, 15);
        const left = drops.mock.calls.map(([item]) => (typeof item === 'number' ? item : item.itemId));
        drops.mockRestore();
        expect(left).toHaveLength(1);
        expect(['rs:restore_potion_4', 'rs:strength_potion_4'].map(key => gameId(key))).toContain(left[0]);
        expect(eventWith(me())).toBeUndefined();
    }, 200_000);

    it('is the pillory, whose lock begins again with one more for a wrong key', async () => {
        fillPack(me(), { 'rs:coins': 300 });
        const before = JSON.stringify(me().inventory.items);
        expect(bringEvent(me(), 'pillory', { work: 'pickpocketing' })).toBe(true);
        await until(() => !me().position.equals(FIELD) && me().lock.confined, 14);
        const cage = me().position.copy();
        expect(me().instance).toBe(scene.world.globalInstance);
        const south = cage.y === 3407 ? 1 : -1;
        const tramp = await scene.world.spawnNpc(
            'rs:tramp:2792',
            new Position(cage.x + 2, cage.y + 3 * south, 0),
            'SOUTH',
            0,
            me().instance,
            { respawn: false },
        );
        const pelted = lines((await time.advance(4)).observations);
        const door = `object:6836@${cage.x},${cage.y + south}`;
        /** The lock's shape and the three keys', by what the client is told of them. */
        const models = jest.spyOn(me().outgoingPackets, 'updateWidgetModel1');
        const shown = (child: number): number => models.mock.calls.filter(([, part]) => part === child).at(-1)![2];
        const opens = async (): Promise<void> => {
            await clickInView(player, time, door, 'Unlock');
            await until(() => me().interfaceState.widgetOpen('screen', PILLORY), 8);
            await time.advance(2);
        };
        const tries = async (right: boolean): Promise<void> => {
            const fits = [3, 4, 5].findIndex(child => shown(child) === shown(2) - 4);
            expect(fits).toBeGreaterThanOrEqual(0);
            await player.click(`widget:${(PILLORY << 16) | (6 + (right ? fits : (fits + 1) % 3))}`);
            await time.advance(2);
        };
        /** How many locks the client shows along the top, and how many bolts. */
        const alongTheTop = async (): Promise<number[]> => {
            const { screen = [] } = (await player.interfaces()).widgets;
            const seen = (from: number): number =>
                screen.filter(({ id, visible }) => visible && id >= ((PILLORY << 16) | from) && id < ((PILLORY << 16) | (from + 6))).length;
            return [seen(9), seen(15)];
        };
        await opens();
        expect(await alongTheTop()).toEqual([3, 3]);
        await tries(true);
        await tries(false);
        expect(me().interfaceState.widgetOpen('screen', PILLORY)).toBe(false);
        await clickInView(player, time, door, 'Unlock');
        await time.advance(3);
        expect(me().interfaceState.widgetOpen('screen', PILLORY)).toBe(false);
        expect(me().position.equals(cage)).toBe(true);
        pelted.push(...lines((await time.advance(26)).observations));
        await opens();
        // One more for the wrong key (Jagex's article, 6 December 2006)
        expect(await alongTheTop()).toEqual([4, 4]);
        const said = jest.spyOn(me(), 'sendMessage');
        for (let lock = 0; lock < 4; lock++) {
            await tries(true);
        }
        await until(() => me().position.equals(FIELD), 6);
        expect(said).toHaveBeenCalledWith("You solved a lock! That's 3 down and 1 to go!");
        expect(said).toHaveBeenCalledWith("You've escaped!");
        said.mockRestore();
        models.mockRestore();
        expect(pelted).toContain('Take that you thief!');
        tramp.despawn();
        expect(eventWith(me())).toBeUndefined();
        // The pack is as it was, or has more coins: anything else lies at their feet
        expect(JSON.stringify(me().inventory.items) === before || held('rs:coins') > 300).toBe(true);
    }, 400_000);
});
