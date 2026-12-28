import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { combatStateOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { setSpellbook } from '@plugins/combat/core/spellbook';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The Ancient Magicks through the client: the ancient altar turns the magic tab to the second book, a rush is cast
 * from it by clicking, and each element's effect lands: Smoke poisons, Shadow lowers Attack, Blood heals the
 * caster, Ice holds the target, and an Ice Barrage in a multi-way area strikes and holds the creature beside the
 * target too.
 */
const PLAYER = { x: 3222, y: 3218 };
const ANCIENT_BOOK = 193;
const MAGIC_TAB = 6;
const ANCIENT_ALTAR = 6552;
const RUNES = [
    { itemId: 560, amount: 200 }, // death
    { itemId: 562, amount: 200 }, // chaos
    { itemId: 565, amount: 200 }, // blood
    { itemId: 566, amount: 200 }, // soul
    { itemId: 554, amount: 200 }, // fire
    { itemId: 556, amount: 200 }, // air
    { itemId: 555, amount: 200 }, // water
];
const BUTTONS = { smokeRush: 83, shadowRush: 131, bloodRush: 45, iceRush: 5, iceBarrage: 35 };

const harness = () => activeWorld.findPlayer('harness')!;

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

describe('the ancient altar', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let prayed: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 161 });
        scene.placePlayer({ at: PLAYER });
        scene.spawnObject({ id: ANCIENT_ALTAR, at: { x: PLAYER.x + 2, y: PLAYER.y + 2 } });
        ({ player, time } = await scene.begin());
        const altar = (await player.look(4)).entities.find(entity => entity.type === 'object' && entity.id === ANCIENT_ALTAR)!;
        await player.click(altar.ref, 'Pray-at');
        prayed = (await time.advance(6)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('turns the magic tab to the Ancient Magicks, in the game words', async () => {
        expect(messages(prayed)).toContain('You feel a strange wisdom fill your mind...');
        expect((await player.interfaces()).interfaces.tabs[MAGIC_TAB]).toBe(ANCIENT_BOOK);
    });

    it("has the Ancient Magicks' casting animations", async () => {
        for (const id of [1978, 1979]) {
            expect((await player.animation(id)).exists).toBe(true);
        }
    });

    it('turns it back on a second prayer', async () => {
        const altar = (await player.look(4)).entities.find(entity => entity.type === 'object' && entity.id === ANCIENT_ALTAR)!;
        await player.click(altar.ref, 'Pray-at');
        const again = (await time.advance(4)).observations;
        expect(messages(again)).toContain('You feel a strange drain upon your memory...');
        expect((await player.interfaces()).interfaces.tabs[MAGIC_TAB]).toBe(192);
    });
});

/**
 * One rush cast from the ancient book by clicking it, until a hit lands that harms; returns what was seen. Ice holds with a hit of nothing too,
 * and whoever has thawed is not held again at once, so for it the first hit is the last cast (`harming`).
 */
const castUntilHit = async (player: PlayerChannel, time: Lockstep, button: number, target: Npc, harming = true): Promise<Observation[]> => {
    const seen: Observation[] = [];
    for (let cast = 0; cast < 4; cast++) {
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        await player.click(`widget:${(ANCIENT_BOOK << 16) | button}`);
        const knight = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.index === target.worldIndex)!;
        // Struck from farther off than it goes, it has backed away from the first
        await clickInView(player, time, knight.ref, 'Cast');
        seen.push(...(await time.advance(7)).observations);
        if (
            seen.some(
                observation =>
                    observation.type === 'npc.hit' &&
                    observation.index === target.worldIndex &&
                    (!harming || Number(observation.damage) > 0),
            )
        ) {
            break;
        }
    }
    return seen;
};

describe.each([
    ['Smoke Rush', BUTTONS.smokeRush, 'poisons the knight'],
    ['Shadow Rush', BUTTONS.shadowRush, "lowers the knight's Attack"],
    ['Blood Rush', BUTTONS.bloodRush, 'heals the caster a quarter of the damage'],
    ['Ice Rush', BUTTONS.iceRush, 'holds the knight where it stands'],
])('%s', (name, button, effect) => {
    let scene: Scene;
    let knight: Npc;
    let seen: Observation[];
    let hitpointsBefore: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 162 });
        scene.placePlayer({
            at: PLAYER,
            skills: { magic: 99, hitpoints: 99, defence: 99 },
            inventory: RUNES,
            settings: { autoRetaliateEnabled: false },
        });
        knight = await scene.spawnNpc('rs:black_knight', { x: PLAYER.x + 4, y: PLAYER.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        setSpellbook(harness(), 'ancient');
        setHitpoints(harness(), 50);
        hitpointsBefore = 50;
        await time.advance(1);
        seen = await castUntilHit(player, time, button, knight, button !== BUTTONS.iceRush);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(`is cast from the ancient book and ${effect}`, () => {
        expect(seen.some(observation => observation.type === 'npc.hit' && observation.index === knight.worldIndex)).toBe(true);
        const state = scene.truth().npcs.find(npc => npc.index === knight.worldIndex)!;
        if (name === 'Smoke Rush') {
            expect(combatStateOf(knight).poison).toBeGreaterThan(0);
        } else if (name === 'Shadow Rush') {
            expect(state.skills.attack).toBeLessThan(25);
        } else if (name === 'Blood Rush') {
            // Every landing hit healed; the knight's blows were off, as the player does not fight back and defends well
            const healed = seen
                .filter(observation => observation.type === 'npc.hit' && observation.index === knight.worldIndex)
                .reduce((sum, observation) => sum + Math.floor(Number(observation.damage) / 4), 0);
            const struck = seen
                .filter(observation => observation.type === 'self.hit')
                .reduce((sum, observation) => sum + Number(observation.damage), 0);
            expect(scene.truth().player.combat.hitpoints).toBe(hitpointsBefore + healed - struck);
            expect(messages(seen)).toContain("You drain some of your opponent's health.");
        } else {
            expect(state.frozen).toBe(true);
        }
    });
});

describe('Ice Barrage among black knights in a multi-way area', () => {
    const FIELD = { x: 3080, y: 3424 };
    let scene: Scene;
    let first: Npc;
    let second: Npc;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 163 });
        scene.placePlayer({
            at: FIELD,
            skills: { magic: 99, hitpoints: 99, defence: 99 },
            inventory: RUNES,
            settings: { autoRetaliateEnabled: false },
        });
        first = await scene.spawnNpc('rs:black_knight', { x: FIELD.x + 3, y: FIELD.y }, 'WEST', { respawn: false });
        second = await scene.spawnNpc('rs:black_knight', { x: FIELD.x + 4, y: FIELD.y + 1 }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        setSpellbook(harness(), 'ancient');
        await time.advance(1);
        seen = await castUntilHit(player, time, BUTTONS.iceBarrage, first, false);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is cast with the barrage animation and strikes both knights', () => {
        expect(seen.some(observation => observation.type === 'self.animation' && observation.id === 1979)).toBe(true);
        for (const knight of [first, second]) {
            expect(seen.some(observation => observation.type === 'npc.hit' && observation.index === knight.worldIndex)).toBe(true);
        }
    });

    it('holds both knights where they stand', () => {
        for (const knight of [first, second]) {
            expect(scene.truth().npcs.find(npc => npc.index === knight.worldIndex)?.frozen).toBe(true);
        }
    });
});
