import { findItem } from '@engine/config/config-handler';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';

/**
 * The wall beast (wall-beast.plugin.ts): a hole in the wall that reaches for whoever ends a tick on the tile south of
 * it. Here a hole stands on open ground and the player walks past it along that row, so the route runs through its
 * tile and on. Recorded (r227): the route ends there, and two ticks later a spiny helmet repels the beast, which comes
 * out (1805, the foiled sound 895), claws two ticks after that at a player still in reach, goes back into the wall
 * (1801) 18 ticks after the repel if nobody fights it, and is a hole again two ticks after it falls. Without the helmet
 * (recorded once, rsprox 1441 ticks 1235 to 1247): the player is caught, told so, and held for 9 ticks, can't walk away, and is let go with up to 18
 * damage; the hole stays a hole.
 */
const FRONT = { x: 3222, y: 3218 };
const HOLE_AT = { x: FRONT.x, y: FRONT.y + 1 };
const FROM = { x: FRONT.x - 2, y: FRONT.y };
const PAST = { x: FRONT.x + 2, y: FRONT.y };
const AWAY = { x: FRONT.x - 3, y: FRONT.y - 1 };

const REPELLED = 'Your helmet repels the wall beast!';
const FOILED = 1805;
const FOILED_SOUND = 895;
const CLAW = 1802;
const DEATH = 1804;
const GONE = 1801;
const GRABBED = 1809;
const HELD = 1810;
const LET_GO = 1811;

const spinyHelmet = () => ({ head: { itemId: findItem('rs:spiny_helmet')!.gameId, amount: 1 } });
const of = (seen: Observation[], type: string) => seen.filter(o => o.type === type);
const arrivedAtFront = (seen: Observation[]): number =>
    of(seen, 'self.moved').find(o => {
        const to = o.to as { x: number; y: number };
        return to.x === FRONT.x && to.y === FRONT.y;
    })!.tick;
const namesNear = async (player: PlayerChannel): Promise<string[]> =>
    (await player.look(4)).entities.filter(entity => entity.type === 'npc').map(entity => String(entity.name));

describe('a wall beast, a player with a spiny helmet who walks on', () => {
    let scene: Scene;
    const seen: Observation[] = [];
    let arrived: number;
    let repelled: number;
    let stoppedAt: { x: number; y: number };
    let namesOut: string[];
    let namesBack: string[];
    let stoppedAway: { x: number; y: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 233 });
        // Not fighting back: the beast may claw once before the player is out of reach, and this player walks on
        scene.placePlayer({
            at: FROM,
            skills: { hitpoints: 99, slayer: 35 },
            equipment: spinyHelmet(),
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:hole_in_the_wall', HOLE_AT, 'SOUTH', { respawn: false });
        const { player, time } = await scene.begin();
        await player.walkTo(PAST.x, PAST.y);
        const repel = await time.until({ observation: 'message.ReceiveChatboxMessage', where: { message: REPELLED }, maxTicks: 15 });
        seen.push(...repel.observations);
        stoppedAt = scene.truth().player.position;
        namesOut = await namesNear(player);
        await player.walkTo(AWAY.x, AWAY.y);
        const back = await time.until({ observation: 'npc.animation', where: { animation: GONE }, maxTicks: 30 });
        seen.push(...back.observations);
        namesBack = await namesNear(player);
        stoppedAway = scene.truth().player.position;
        arrived = arrivedAtFront(seen);
        repelled = of(seen, 'message.ReceiveChatboxMessage').find(o => o.message === REPELLED)!.tick;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('stops the player on the tile in front of the hole', () => {
        expect(stoppedAt).toMatchObject(FRONT);
    });

    it('is repelled two ticks after the player stops there, and comes out of the wall', () => {
        expect(repelled - arrived).toBe(2);
        expect(of(seen, 'npc.animation').find(o => o.animation === FOILED)?.tick).toBe(repelled);
        expect(of(seen, 'message.PlaySound').some(o => o.soundId === FOILED_SOUND && o.tick === repelled)).toBe(true);
        expect(namesOut).toContain('Wall Beast');
        expect(namesOut).not.toContain('Hole in the wall');
    });

    it('stays in its wall, and goes back into it 18 ticks after the repel or its last claw', () => {
        const claws = of(seen, 'npc.animation').filter(o => o.animation === CLAW);
        // A claw at most while the player is still in front of it, before their first step away
        const leftFront = of(seen, 'self.moved').find(o => o.tick > repelled)!.tick;
        expect(claws.every(o => o.tick <= leftFront)).toBe(true);
        const lastActive = Math.max(repelled, ...claws.map(o => o.tick));
        expect(of(seen, 'npc.animation').find(o => o.animation === GONE)!.tick - lastActive).toBe(18);
        // Away and out of its reach, wherever the client's route ended
        expect(Math.max(Math.abs(stoppedAway.x - FRONT.x), Math.abs(stoppedAway.y - FRONT.y))).toBeGreaterThan(1);
        expect(namesBack).toContain('Hole in the wall');
        expect(namesBack).not.toContain('Wall Beast');
    });
});

describe('a wall beast, a player with a spiny helmet who fights it', () => {
    let scene: Scene;
    const seen: Observation[] = [];
    let repelled: number;
    let died: number;
    let namesAfter: string[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 239 });
        scene.placePlayer({
            at: FROM,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, slayer: 35 },
            equipment: spinyHelmet(),
        });
        await scene.spawnNpc('rs:hole_in_the_wall', HOLE_AT, 'SOUTH', { respawn: true });
        const { player, time } = await scene.begin();
        await player.walkTo(PAST.x, PAST.y);
        const repel = await time.until({ observation: 'message.ReceiveChatboxMessage', where: { message: REPELLED }, maxTicks: 15 });
        seen.push(...repel.observations);
        repelled = of(seen, 'message.ReceiveChatboxMessage').find(o => o.message === REPELLED)!.tick;
        const beast = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Wall Beast')!;
        await player.click(beast.ref, 'Attack');
        const death = await time.until({ observation: 'npc.animation', where: { animation: DEATH }, maxTicks: 150 });
        seen.push(...death.observations);
        died = of(seen, 'npc.animation').find(o => o.animation === DEATH)!.tick;
        seen.push(...(await time.advance(2)).observations);
        namesAfter = await namesNear(player);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('claws at the player still in reach two ticks after the repel', () => {
        expect(of(seen, 'npc.animation').find(o => o.animation === CLAW)!.tick - repelled).toBe(2);
    });

    it('falls, and is a hole in the wall again two ticks later', () => {
        expect(died).toBeGreaterThan(repelled);
        expect(namesAfter).toContain('Hole in the wall');
        expect(namesAfter).not.toContain('Wall Beast');
    });
});

describe('a wall beast, a player without a spiny helmet', () => {
    let scene: Scene;
    const seen: Observation[] = [];
    let arrived: number;
    let grabbed: number;
    let heldAt: { x: number; y: number };
    let names: string[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 241 });
        scene.placePlayer({ at: FROM, skills: { hitpoints: 99 } });
        await scene.spawnNpc('rs:hole_in_the_wall', HOLE_AT, 'SOUTH', { respawn: false });
        const { player, time } = await scene.begin();
        await player.walkTo(PAST.x, PAST.y);
        const grab = await time.until({ observation: 'self.animation', where: { id: GRABBED }, maxTicks: 15 });
        seen.push(...grab.observations);
        grabbed = of(seen, 'self.animation').find(o => o.id === GRABBED)!.tick;
        // Held: a click away goes nowhere until the beast lets go
        await player.walkTo(AWAY.x, AWAY.y);
        seen.push(...(await time.advance(5)).observations);
        heldAt = scene.truth().player.position;
        names = await namesNear(player);
        seen.push(...(await time.advance(5)).observations);
        arrived = arrivedAtFront(seen);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('catches the player two ticks after they stop in front of it', () => {
        expect(grabbed - arrived).toBe(2);
        expect(of(seen, 'self.animation').find(o => o.id === HELD)?.tick).toBe(grabbed + 1);
        expect(of(seen, 'message.ReceiveChatboxMessage').map(({ message, tick }) => [message, tick])).toEqual([
            ['A giant hand appears and grabs your head!', grabbed],
        ]);
        expect(of(seen, 'message.PlaySound').find(({ soundId }) => soundId === 893)?.tick).toBe(grabbed);
    });

    it('holds them where they stand, and stays a hole', () => {
        expect(heldAt).toMatchObject(FRONT);
        expect(names).toContain('Hole in the wall');
        expect(names).not.toContain('Wall Beast');
    });

    // OSRS, rsprox 1441 ticks 1237 to 1246
    it('lets go 9 ticks after the grab, with 1 to 18 damage', () => {
        expect(of(seen, 'self.animation').find(o => o.id === LET_GO)?.tick).toBe(grabbed + 9);
        const hits = of(seen, 'self.hit');
        expect(hits).toHaveLength(1);
        expect(hits[0].tick).toBe(grabbed + 9);
        expect(Number(hits[0].damage)).toBeGreaterThanOrEqual(1);
        expect(Number(hits[0].damage)).toBeLessThanOrEqual(18);
    });
});
