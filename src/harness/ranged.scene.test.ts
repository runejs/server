import { rangedHitDelay } from '@plugins/combat/core/formulas';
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
const BRONZE_ARROW = 882;
const SHOOT = 426;
const BRONZE_ARROW_LAUNCH = 19;
const FENCE = 2068;
const RAILING = 14;
const ARROWS = 12;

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
        expect(Number(firstHit.tick)).toBe(firstShot + rangedHitDelay(DISTANCE));
    });

    it('shoots at the bow speed', () => {
        const ticks = shots().map(observation => Number(observation.tick));
        for (let i = 1; i < ticks.length; i++) {
            expect(ticks[i] - ticks[i - 1]).toBe(4);
        }
    });

    it('spends an arrow a shot, and drops most of them at the goblin', async () => {
        expect(arrowsLeft).toBe(ARROWS - shots().length);
        const fallen = (await player.look(6)).groundItems.filter(item => item.id === BRONZE_ARROW);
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
