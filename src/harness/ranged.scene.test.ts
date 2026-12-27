import { ARROW, playerShotTicks } from '@plugins/combat/core/projectiles';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Ranged through the client: a shortbow and bronze arrows against a goblin five tiles away. The shot animation
 * and launch graphic play, the hit lands after the arrow's flight, the quiver empties an arrow a shot, spent
 * arrows lie at the goblin's feet, and ranged experience arrives. A railing between the two is no cover from an
 * arrow, as it is from a blade; a wooden fence is cover from both.
 */
const SHORTBOW = 841;
const GOBLIN_HIT = 472;
const BRONZE_ARROW = 882;
const SHOOT = 426;
const BRONZE_ARROW_LAUNCH = 19;
const FENCE = 2068;
const RAILING = 14;
const ARROWS = 12;
const BRONZE_DART = 806;
// human_stake2 in 2004scape; 582 is a goblin chat animation
const THROW = 929;
const DARTS = 4;
const CROSSBOW_GUARD = 'rs:guard:1';
const GUARD_ID = 10;
const FIRES_CROSSBOW = 427;
const CROSSBOW = 2695;
const GUARD_HIT = 1979;

describe('shooting a goblin with a shortbow', () => {
    const SEED = 21;
    const PLAYER = { x: 3222, y: 3218 };
    const GOBLIN_TILE = { x: 3222, y: 3223 };
    const DISTANCE = GOBLIN_TILE.y - PLAYER.y;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let fight: Observation[] = [];
    let arrowsLeft: number;
    let experienceBefore: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: PLAYER,
            skills: { ranged: 30 },
            equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: ARROWS } },
        });
        await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;

        const before = await player.look(6);
        experienceBefore = before.skills.ranged.xp;
        const goblin = before.entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin');
        await player.click(goblin!.ref, 'Attack');
        fight = (await time.advance(24)).observations;
        arrowsLeft = scene.world.findPlayer(scene.username)?.getEquippedItem('quiver')?.amount ?? 0;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const of = (type: string) => fight.filter(observation => observation.type === type);
    const shots = () => of('self.animation').filter(observation => observation.id === SHOOT);

    it('shoots from where it stands, without walking up', () => {
        expect(of('self.moved')).toHaveLength(0);
        expect(shots().length).toBeGreaterThanOrEqual(2);
    });

    it('plays the launch graphic with the shot', () => {
        expect(of('self.graphic').some(observation => observation.id === BRONZE_ARROW_LAUNCH)).toBe(true);
    });

    it('lands the hit after the flight, later than a blade would', () => {
        const firstShot = Number(shots()[0].tick);
        const firstHit = of('npc.hit')[0];
        expect(firstHit).toBeDefined();
        // The flight's whole ticks and OSRS's processing tick (plans/server/review/combat-hits.md HQ-5)
        expect(Number(firstHit.tick)).toBe(firstShot + playerShotTicks(ARROW, DISTANCE));
    });

    // 1.2 seconds after 56 shots on two films of 2013, and the tick of the splat in OSRS's recordings
    it('has the goblin cry out in the tick of each hitsplat, whatever the flight of the arrow', () => {
        const cries = of('message.PlaySound').filter(observation => Number(observation.soundId) === GOBLIN_HIT);
        expect(cries.map(({ tick }) => tick)).toEqual(of('npc.hit').map(({ tick }) => tick));
        expect(cries.map(({ delay }) => Number(delay))).toEqual(cries.map(() => 0));
    });

    it('shoots at the bow speed', () => {
        const ticks = shots().map(observation => Number(observation.tick));
        for (let i = 1; i < ticks.length; i++) {
            expect(ticks[i] - ticks[i - 1]).toBe(4);
        }
    });

    it('spends an arrow a shot, and drops most of them at the goblin', async () => {
        expect(arrowsLeft).toBe(ARROWS - shots().length);
        // The goblin steps back when it is struck, so an arrow may lie further off than it stood
        const fallen = (await player.look(10)).groundItems.filter(item => item.id === BRONZE_ARROW);
        expect(fallen.length).toBeGreaterThan(0);
    });

    it('earns ranged experience for the damage', async () => {
        const damage = of('npc.hit').reduce((sum, hit) => sum + Number(hit.damage), 0);
        expect(damage).toBeGreaterThan(0);
        expect((await player.look(0)).skills.ranged.xp - experienceBefore).toBe(damage * 4);
    });
});

/**
 * A row of wall objects between the archer and the goblin: a railing lets an arrow through, as the cache says
 * it does, while the wooden fence blocks sight and the archer has to go round it before shooting.
 */
describe.each([
    ['a railing', RAILING, true],
    ['a fence', FENCE, false],
])('shooting a goblin across %s', (_, barrier, seeThrough) => {
    const SEED = 22;
    const PLAYER = { x: 3222, y: 3218 };
    const BARRIER_ROW = 3220;
    const GOBLIN_TILE = { x: 3222, y: 3222 };

    let scene: Scene;
    let fight: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: PLAYER,
            skills: { ranged: 30 },
            equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: ARROWS } },
        });
        await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        for (let x = GOBLIN_TILE.x - 3; x <= GOBLIN_TILE.x + 3; x++) {
            // Along the south edge of the row between the two
            scene.spawnObject({ id: barrier, at: { x, y: BARRIER_ROW }, type: 0, orientation: 3 });
        }
        const { player, time } = await scene.begin();
        const goblin = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin');
        await player.click(goblin!.ref, 'Attack');
        fight = (await time.advance(24)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(seeThrough ? 'hits the goblin across it without moving' : 'goes round it before the first shot', () => {
        const firstShot = fight.find(observation => observation.type === 'self.animation' && observation.id === SHOOT);
        const movedBeforeShooting = fight.some(
            observation =>
                observation.type === 'self.moved' && Number(observation.tick) <= Number(firstShot?.tick ?? Number.POSITIVE_INFINITY),
        );
        expect(firstShot).toBeDefined();
        expect(movedBeforeShooting).toBe(!seeThrough);
        expect(fight.some(observation => observation.type === 'npc.hit')).toBe(true);
    });
});

/**
 * Thrown: darts are their own ammunition, thrown one a turn at their own speed until the last, which ends the
 * fight with a word.
 */
describe('throwing darts at a guard', () => {
    const SEED = 23;
    const PLAYER = { x: 3222, y: 3218 };
    // A guard: twenty-two hitpoints outlast four darts, where a goblin's five fall to the third
    const GUARD_TILE = { x: 3222, y: 3221 };

    let scene: Scene;
    let player: PlayerChannel;
    let fight: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: PLAYER,
            skills: { ranged: 30 },
            equipment: { main_hand: { itemId: BRONZE_DART, amount: DARTS } },
            // Or the guard's blows would have the empty-handed player punching it, and the fight would go on
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:guard', GUARD_TILE);
        const begun = await scene.begin();
        player = begun.player;
        const guard = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === 'Guard');
        await player.click(guard!.ref, 'Attack');
        fight = (await begun.time.advance(20)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('throws every dart, three ticks apart, and no more', () => {
        const throws = fight
            .filter(observation => observation.type === 'self.animation' && observation.id === THROW)
            .map(o => Number(o.tick));
        expect(throws).toHaveLength(DARTS);
        for (let i = 1; i < throws.length; i++) {
            expect(throws[i] - throws[i - 1]).toBe(3);
        }
    });

    it('says when the last one has gone, with an empty hand', async () => {
        const look = await player.look(0);
        expect(look.chat.some(line => line.text === 'That was your last one!')).toBe(true);
        expect(scene.world.findPlayer(scene.username)?.getEquippedItem('main_hand')).toBeNull();
        expect(scene.truth().player.combat.target).toBeNull();
    });

    it('turns the combat tab back to fists once the hand is empty', async () => {
        expect((await player.interfaces()).interfaces.tabs[0]).toBe(92);
    });
});

/**
 * An NPC that shoots: the crossbow guard fights back from range with its own projectile, without walking up.
 */
describe('shot at by a guard', () => {
    const SEED = 24;
    const PLAYER = { x: 3222, y: 3218 };
    const GUARD_TILE = { x: 3222, y: 3223 };

    let scene: Scene;
    let fight: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: PLAYER,
            skills: { ranged: 30, hitpoints: 50 },
            equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: ARROWS } },
        });
        await scene.spawnNpc(CROSSBOW_GUARD, GUARD_TILE);
        const { player, time } = await scene.begin();
        const guard = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.id === GUARD_ID);
        await player.click(guard!.ref, 'Attack');
        fight = (await time.advance(24)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('shoots back from where it stands', () => {
        const shotBack = fight.filter(
            observation => observation.type === 'npc.animation' && observation.id === GUARD_ID && observation.animation === FIRES_CROSSBOW,
        );
        expect(shotBack.length).toBeGreaterThan(0);
        // Heard as the crossbow his model holds, and struck as the other guards are
        const heardAt = (sound: number) =>
            fight.filter(({ type, soundId }) => type === 'message.PlaySound' && soundId === sound).map(({ tick }) => tick);
        expect(heardAt(CROSSBOW)).toEqual(shotBack.map(({ tick }) => tick));
        expect(heardAt(GUARD_HIT).length).toBeGreaterThan(0);
        expect(fight.some(observation => observation.type === 'self.hit')).toBe(true);
        expect(scene.truth().npcs.find(npc => npc.key === CROSSBOW_GUARD)?.position).toEqual({ ...GUARD_TILE, level: 0 });
    });
});
