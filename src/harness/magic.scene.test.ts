import { SPELL, flightCycles, flightTicks } from '@plugins/combat/core/projectiles';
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
        // The flight's whole ticks and one more, as 2004scape queues a player's spell
        expect(Number(hit.tick)).toBe(landed.castTick + flightTicks(flightCycles(SPELL, landed.distance)) + 1);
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

/**
 * An NPC that casts: a young dark wizard sees a weak player, walks into range and casts from where it stands, with
 * the cast animation and either the impact or the splash landing on the player. The young ones cast Water Strike and
 * Confuse, the bearded ones Earth Strike and Weaken (890 casts recorded in OSRS, and Lost City 377's dark_wizard.rs2).
 */
describe.each([
    { who: 'rs:dark_wizard:0', id: 174, casts: [711, 716], impacts: [95, 104] },
    { who: 'rs:dark_wizard:1', id: 172, casts: [711, 717], impacts: [98, 107] },
])('$who casting at a weak player', ({ who, id, casts, impacts }) => {
    const SEED = 26;
    const PLAYER = { x: 3222, y: 3218 };
    const WIZARD_TILE = { x: 3222, y: 3222 };
    const SPLASH = 85;

    let scene: Scene;
    let observed: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: PLAYER, skills: { hitpoints: 30 }, settings: { autoRetaliateEnabled: false } });
        await scene.spawnNpc(who, WIZARD_TILE);
        const { time } = await scene.begin();
        observed = [];
        for (let tick = 0; tick < 60; tick++) {
            const { skills } = scene.world.findPlayer(scene.username)!;
            skills.setLevel('hitpoints', 30);
            // Whoever is under a curse is not cursed again, and the first may have landed before this was watched
            skills.setLevel('attack', 1);
            skills.setLevel('strength', 1);
            observed.push(...(await time.advance(1)).observations);
        }
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('casts its strike and its curse at the player unprovoked, and they land or splash on them', () => {
        const cast = observed.filter(o => o.type === 'npc.animation' && o.id === id).map(({ animation }) => Number(animation));
        expect([...new Set(cast)].sort()).toEqual(casts);
        const arrived = observed.filter(o => o.type === 'self.graphic' && Number(o.id) > 0).map(o => Number(o.id));
        expect(arrived.some(graphic => impacts.includes(graphic))).toBe(true);
        expect(arrived.every(graphic => [...impacts, SPLASH].includes(graphic))).toBe(true);
    });
});

/**
 * Autocast: a staff of air set to Wind Strike through the tab's Spell style and the spell list keeps casting at
 * the goblin every five ticks, the staff standing in for the air runes.
 */
describe('a staff of air set to autocast Wind Strike', () => {
    const SEED = 27;
    const PLAYER = { x: 3222, y: 3218 };
    const GOBLIN_TILE = { x: 3222, y: 3222 };
    const STAFF_OF_AIR = 1381;
    // human_caststrike_staff
    const STAFF_CAST = 1162;
    const STAFF_TAB = 90;
    const SPELL_STYLE_BUTTON = 5;
    const SPELL_LIST = 319;
    const COMBAT_TAB = 0;

    let scene: Scene;
    let player: PlayerChannel;
    let fight: Observation[] = [];
    let listShown: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: PLAYER,
            skills: { magic: 13, hitpoints: 30 },
            equipment: { main_hand: STAFF_OF_AIR },
            inventory: [{ itemId: MIND_RUNE, amount: RUNES }],
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        const begun = await scene.begin();
        player = begun.player;
        const { time } = begun;

        await player.openTab(COMBAT_TAB);
        await time.advance(1);
        await player.click(`widget:${(STAFF_TAB << 16) | SPELL_STYLE_BUTTON}`);
        await time.advance(2);
        listShown = (await player.interfaces()).interfaces.tabs[COMBAT_TAB] === SPELL_LIST;
        await player.click(`widget:${(SPELL_LIST << 16) | WIND_STRIKE}`);
        await time.advance(2);

        const goblin = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin');
        await player.click(goblin!.ref, 'Attack');
        fight = (await time.advance(18)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens the spell list from the Spell style', () => {
        expect(listShown).toBe(true);
    });

    it('keeps casting, five ticks apart, using only mind runes', async () => {
        const casts = fight
            .filter(observation => observation.type === 'self.animation' && observation.id === STAFF_CAST)
            .map(o => Number(o.tick));
        expect(casts.length).toBeGreaterThanOrEqual(3);
        for (let i = 1; i < casts.length; i++) {
            expect(casts[i] - casts[i - 1]).toBe(5);
        }
        const inventory = (await player.look(0)).inventory;
        expect(inventory.find(item => item.id === MIND_RUNE)?.amount).toBe(RUNES - casts.length);
    });
});
