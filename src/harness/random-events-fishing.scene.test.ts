import type { SkillTurn } from '@engine/action/pipe/skill-turn.action';
import { gameId } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { combatStateOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { bringEvent, makeEventDue } from '@plugins/random-events/core/events';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The random events of fishing and burying (plans/server/review/random-events.md, part 3): the big fish that spits a tool out where it
 * can be fetched, the whirlpool that keeps it from one who fishes on, and the three who set upon a player.
 */
const FIELD = new Position(3222, 3218, 0);
/** A sea spot of net and bait, on the grass beside the player: what a spot does does not hang on water. */
const SPOT = 'rs:fishing_spot:316';
const WHIRLPOOL = 'rs:fishing_spot:404';
const NET = 'rs:small_fishing_net';

describe('a random event by the water and the grave', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let spot: Npc;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const visitor = (prefix: string): Npc | undefined =>
        scene.world.npcList.find(npc => npc?.exists && npc.scripted && npc.key.startsWith(prefix)) ?? undefined;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const said = (seen: Observation[]): string[] =>
        seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    const fishing = (): SkillTurn => ({ work: 'fishing', npc: spot, tool: NET });
    const clickSpot = async (option: string): Promise<void> => {
        const found = (await player.look(5)).entities.find(entity => entity.type === 'npc' && entity.index === spot.worldIndex)!;
        await player.click(found.ref, option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2214 });
        scene.placePlayer({
            at: FIELD,
            skills: { hitpoints: 99, attack: 40, strength: 40, defence: 40, fishing: 5 },
            settings: { autoRetaliateEnabled: false },
        });
        spot = (await scene.spawnNpc(SPOT, { x: FIELD.x, y: FIELD.y + 1 })) as Npc;
        ({ player, time } = await scene.begin());
    }, 300_000);

    beforeEach(async () => {
        me().interfaceState.closeAllSlots();
        me().teleport(FIELD.copy());
        me().inventory.clear();
        setHitpoints(me(), 99);
        spot.teleport(new Position(FIELD.x, FIELD.y + 1, 0));
        await time.advance(3);
        expect(spot.key).toBe(SPOT);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is a big fish that spits the net out where it can be fetched', async () => {
        me().giveItem(gameId(NET));
        expect(bringEvent(me(), 'big fish', fishing())).toBe(true);
        await time.advance(2);
        expect(spot.key).toBe('rs:big_fish');
        const { observations } = await time.advance(8);
        expect(observations.some(o => o.type === 'message.CreateProjectile' && o.gfxId === 94)).toBe(true);
        expect(spot.key).toBe(SPOT);
        expect(held(NET)).toBe(0);
        const net = (await player.look(10)).groundItems.find(item => item.id === gameId(NET))!;
        expect(net).toBeDefined();
        // It may lie close under the castle's wall, out of the camera's sight: up to it on foot, as whoever fetches it does
        const short = (from: number, to: number): number => to - Math.sign(to - from);
        await player.walkTo(short(FIELD.x, net.at.x), short(FIELD.y, net.at.y));
        await time.advance(6);
        await player.click(net.ref, 'Take');
        await time.advance(4);
        expect(held(NET)).toBe(1);
    }, 120_000);

    it('is a big fish that takes nothing from one who logs out on it', async () => {
        me().giveItem(gameId(NET));
        bringEvent(me(), 'big fish', fishing());
        await time.advance(2);
        await scene.relog(time);
        expect(held(NET)).toBe(1);
        await time.advance(8);
        expect((await player.look(10)).groundItems).toEqual([]);
    }, 120_000);

    it('is a whirlpool that stops who fishes there, and takes the net of one who fishes on', async () => {
        me().giveItem(gameId(NET));
        await clickSpot('Net');
        await time.advance(3);
        expect(bringEvent(me(), 'whirlpool', fishing())).toBe(true);
        expect(spot.key).toBe(WHIRLPOOL);
        const caught = held('rs:raw_shrimp') + held('rs:raw_anchovies');
        await time.advance(15);
        // Left alone, it takes nothing
        expect(held(NET)).toBe(1);

        // Fished again: a first try after four ticks and one every six, and the fifth is the last
        await clickSpot('Net');
        await time.advance(24);
        expect(held(NET)).toBe(1);
        const { observations } = await time.advance(12);
        expect(held(NET)).toBe(0);
        expect(said(observations).some(line => line.startsWith('You catch'))).toBe(false);
        expect(held('rs:raw_shrimp') + held('rs:raw_anchovies')).toBe(caught);

        await time.advance(15);
        expect(spot.key).toBe(SPOT);
    }, 180_000);

    it.each([
        ['river troll', 'rs:river_troll', 'Fishies be mine, leave dem fishies!', fishing],
        ['zombie', 'rs:zombie:4', 'Brainsssss...', (): SkillTurn => ({ work: 'burying' })],
        ['shade', 'rs:shade', 'Leave this place mortal!', (): SkillTurn => ({ work: 'burying' })],
    ])(
        'is a %s, who sets upon the player and lets them run',
        async (key, prefix, cry, turn) => {
            expect(bringEvent(me(), key, turn())).toBe(true);
            const { observations } = await time.advance(20);
            expect(observations.filter(o => o.type === 'npc.chat').map(o => o.text)).toContain(cry);
            const guardian = visitor(prefix)!;
            expect(guardian.combatLevel).toBe(79);
            expect(combatStateOf(guardian).target).toBe(me());
            me().teleport(new Position(FIELD.x + 20, FIELD.y, 0));
            await time.advance(25);
            expect(visitor(prefix)).toBeUndefined();
        },
        120_000,
    );

    it('comes of a bone that is buried, once it is in the ground', async () => {
        me().giveItem(gameId('rs:bones'));
        makeEventDue(me());
        await player.openTab(3);
        await time.advance(1);
        const before = me().skills.get('prayer').exp;
        await player.click('item:0', 'Bury');
        await time.advance(4);
        expect(held('rs:bones')).toBe(0);
        expect(me().skills.get('prayer').exp).toBeGreaterThan(before);
        const came = ['rs:genie', 'rs:mysterious_old_man', 'rs:drunken_dwarf', 'rs:swarm', 'rs:zombie:4', 'rs:shade'].filter(prefix =>
            visitor(prefix),
        );
        expect(came).toHaveLength(1);
    });
});
