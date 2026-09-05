import { magicHitDelay } from '@plugins/combat/core/formulas';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Magic through the client: Wind Strike from the spellbook on a goblin five tiles away. The cast animation and
 * graphic play, the runes go, the hit lands after the spell's flight, the spell's own experience arrives with
 * the cast, and without autocast one click is one cast.
 */
const SPELLBOOK = 192;
const WIND_STRIKE = 0;
const CAST = 711;
const WIND_STRIKE_CAST_GRAPHIC = 90;
const AIR_RUNE = 556;
const MIND_RUNE = 558;
const RUNES = 10;

describe('casting Wind Strike at a goblin', () => {
    const SEED = 25;
    const PLAYER = { x: 3222, y: 3218 };
    const GOBLIN_TILE = { x: 3222, y: 3223 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const fight: Observation[] = [];
    let experienceBefore: number;
    let casts = 0;
    const attempts: Array<{ castTick: number; distance: number }> = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: PLAYER,
            skills: { magic: 13 },
            inventory: [
                { itemId: AIR_RUNE, amount: RUNES },
                { itemId: MIND_RUNE, amount: RUNES },
            ],
            settings: { autoRetaliateEnabled: false },
        });
        const spawned = await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;

        const before = await player.look(6);
        experienceBefore = before.skills.magic.xp;
        const goblin = before.entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin');

        // A spell can splash, which shows nothing on the goblin; cast again until one lands, a click a cast. The
        // goblin fights back after the first cast and walks up, so each cast's distance is read as it is made
        for (casts = 0; casts < 4; casts++) {
            await player.openTab(6);
            await time.advance(1);
            await player.click(`widget:${(SPELLBOOK << 16) | WIND_STRIKE}`);
            await player.click(goblin!.ref, 'Cast');
            const attempt: Observation[] = [];
            for (let tick = 0; tick < 8; tick++) {
                const step = (await time.advance(1)).observations;
                attempt.push(...step);
                const cast = step.find(observation => observation.type === 'self.animation' && observation.id === CAST);
                if (cast) {
                    // NPCs move before the player casts, so where the goblin stands after the tick is where it was hit from
                    const target = scene.truth().npcs.find(npc => npc.index === spawned.worldIndex)?.position ?? GOBLIN_TILE;
                    attempts.push({
                        castTick: Number(cast.tick),
                        distance: Math.max(Math.abs(target.x - PLAYER.x), Math.abs(target.y - PLAYER.y)),
                    });
                }
            }
            fight.push(...attempt);
            if (attempt.some(observation => observation.type === 'npc.hit')) {
                casts++;
                break;
            }
        }
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const of = (type: string) => fight.filter(observation => observation.type === type);

    it('casts from where it stands, once a click', () => {
        expect(of('self.moved')).toHaveLength(0);
        expect(of('self.animation').filter(observation => observation.id === CAST)).toHaveLength(casts);
        expect(of('self.graphic').some(observation => observation.id === WIND_STRIKE_CAST_GRAPHIC)).toBe(true);
    });

    it('lands the hit after the spell has flown', () => {
        const hit = of('npc.hit')[0];
        expect(hit).toBeDefined();
        const landed = attempts[attempts.length - 1];
        expect(Number(hit.tick)).toBe(landed.castTick + magicHitDelay(landed.distance));
    });

    it('takes an air and a mind rune a cast', async () => {
        const inventory = (await player.look(0)).inventory;
        expect(inventory.find(item => item.id === AIR_RUNE)?.amount).toBe(RUNES - casts);
        expect(inventory.find(item => item.id === MIND_RUNE)?.amount).toBe(RUNES - casts);
    });

    it('gives the spell its experience and two magic a point of damage', async () => {
        const damage = of('npc.hit').reduce((sum, hit) => sum + Number(hit.damage), 0);
        const gained = (await player.look(0)).skills.magic.xp - experienceBefore;
        expect(gained).toBeGreaterThanOrEqual(Math.floor(5.5 * casts + 2 * damage));
        expect(gained).toBeLessThanOrEqual(Math.ceil(5.5 * casts + 2 * damage));
    });

    it('is no longer fighting once the cast is done', () => {
        expect(scene.truth().player.combat.target).toBeNull();
    });
});
