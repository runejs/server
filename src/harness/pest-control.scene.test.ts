import { gameId } from '@engine/config/item-keys';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, isDying, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { type PestControlGame, gameOf } from '@plugins/minigames/pest-control/game';
import { pointsOf } from '@plugins/minigames/pest-control/points';
import { serverConfig } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * Pest Control with one player, whom this server lets sail alone: aboard the lander, the island and what comes out of its portals, a gate, a
 * death, the portals destroyed for a point and coins, and a second game lost with the Void Knight.
 */
describe('Pest Control', () => {
    const OUTSIDE = '2657,2639';
    const DEPARTURE = 500;
    /** What puts a cross over each portal on the game's screen. */
    const CROSSES = [2226, 2227, 2228, 2229];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;

    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${self().position.x},${self().position.y}`;
    const game = (): PestControlGame => gameOf(self())!;
    const overlay = async () => ((await player.interfaces()).widgets.walkable ?? []).filter(({ text }) => text).map(({ text }) => text);
    const lines = async () => (await player.look()).chat.map(({ text }) => text);
    const board = async () => {
        const plank = (await player.look(4)).entities.find(entity => entity.type === 'object' && entity.id === 14315)!;
        await player.click(plank.ref, 'Cross');
        await time.advance(4);
    };
    const readOn = async (text: string) => {
        await chat.until(text, 20);
        await time.advance(1);
        await chat.click('Click here to continue');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 105, leaveOutNpcSpawns: [] });
        serverConfig.pestControlMinimumPlayers = 1;
        scene.placePlayer({ at: { x: 2657, y: 2639 } });
        ({ player, time } = await scene.begin());
        for (const skill of ['attack', 'strength', 'defence', 'hitpoints'] as const) {
            self().skills.setExp(skill, self().skills.getExpForLevel(70));
            self().skills.setLevel(skill, 70);
        }
        self().inventory.clear();
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has a squire before the lander who calls for players and explains it', async () => {
        const squire = scene.world.npcList.find((npc): npc is Npc => npc?.key === 'rs:squire:3802')!;
        const called = jest.spyOn(squire, 'say');
        await time.advance(76);
        expect(called.mock.calls).toEqual([['Come on, we need more recruits!']]);
        await player.click(`npc:${squire.worldIndex}`, 'Talk-to');
        expect(await talkThrough(player, time, ["What's going on here?"])).toContain(
            'Simple. We send a lander out every few minutes, however we need at least 1 volunteers',
        );
        self().teleport(new Position(2657, 2639));
        await time.advance(2);
    });

    it('takes who boards the lander, and tells them how long it waits', async () => {
        await board();
        expect(at()).toBe('2661,2639');
        expect(await lines()).toContain('You board the lander.');
        expect(await overlay()).toEqual(
            expect.arrayContaining(['Next Departure: 5 min', 'Players Ready: 1', '(Need 1 to 25 players)', 'Points: 0']),
        );
    });

    it('sails after five minutes, and the Squire says what is wanted', async () => {
        await time.advance(DEPARTURE);
        expect(game()).toBeDefined();
        expect(self().position.x).toBeGreaterThanOrEqual(2656);
        expect(self().position.x).toBeLessThanOrEqual(2659);
        await readOn('You must defend the Void Knight while the portals are unsummoned.');
        expect(await overlay()).toEqual(expect.arrayContaining(['20 Min', '200']));
    });

    it('has towers that are climbed by their ladders, up and down', async () => {
        const climb = async () => {
            const ladder = (await player.look(4)).entities.find(entity => entity.type === 'object' && entity.id === 14296)!;
            await player.click(ladder.ref, 'Climb');
            await time.advance(4);
        };
        self().teleport(new Position(2668, 2601));
        await time.advance(2);
        await climb();
        expect(at()).toBe('2670,2601');
        await climb();
        expect(at()).toBe('2668,2601');
    });

    it('has portals that let out no more than five creatures for the one player', async () => {
        await time.advance(40);
        expect(game().living().length).toBeGreaterThan(0);
        expect(game().living().length).toBeLessThanOrEqual(5);
    });

    it('brings a player who dies back to the lander with all they had', async () => {
        self().giveItem(gameId('rs:hammer'));
        dealDamage(self(), { damage: 99 });
        await time.advance(10);
        expect(isDying(self())).toBe(false);
        expect(gameOf(self())).toBeDefined();
        expect(self().inventory.has(gameId('rs:hammer'))).toBe(true);
        expect(self().position.y).toBeGreaterThan(2600);
    });

    it('is won with the last portal, for a point and coins', async () => {
        const coins = self().inventory.amount(gameId('rs:coins'));
        setHitpoints(game().voidKnight, 100);
        const [first, ...rest] = game().portalsLeft();
        dealDamage(first, { damage: hitpointsOf(first), source: self() });
        await time.advance(3);
        expect(hitpointsOf(game().voidKnight)).toBeGreaterThan(140);
        expect(CROSSES.map(varbit => getVarbitMorphIndex(varbit, self().metadata.configs))).toEqual([1, 0, 0, 0]);
        for (const portal of rest) {
            dealDamage(portal, { damage: hitpointsOf(portal), source: self() });
        }
        await time.advance(4);
        expect(gameOf(self())).toBeUndefined();
        expect(at()).toBe(OUTSIDE);
        await readOn("We've awarded you one Void Knight Commendation point.");
        expect(pointsOf(self())).toBe(1);
        expect(self().inventory.amount(gameId('rs:coins')) - coins).toBe(self().skills.getCombatLevel() * 10);
    });

    it('is lost with the Void Knight', async () => {
        await board();
        await time.advance(DEPARTURE);
        await readOn('You must defend the Void Knight while the portals are unsummoned.');
        const knight = game().voidKnight;
        await time.advance(60);
        expect(
            game()
                .living()
                .some(({ npc }) => combatStateOf(npc).target === knight),
        ).toBe(true);
        dealDamage(knight, { damage: 200 });
        await time.advance(4);
        expect(at()).toBe(OUTSIDE);
        await readOn('The Void Knight was killed, another of our Order has fallen and that Island is lost.');
        expect(pointsOf(self())).toBe(1);
        expect(new Position(2657, 2639).equals(self().position)).toBe(true);
    });
});
