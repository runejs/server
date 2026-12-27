import { gameId } from '@engine/config/item-keys';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Crossbows through the client: each fires what it takes, with its own animation and sound, a bolt that flies flat, and no launch
 * graphic, as some 7,000 shots recorded in OSRS. Karil's could not be fired at all.
 */
const PLAYER = { x: 3222, y: 3218 };
const GOBLIN = { x: 3226, y: 3218 };
const CANT_USE = "You can't use that ammo with your bow.";
const SPECIAL_ENERGY_VARP = 300;
const CROSSBOW_TAB = 79;
const SPECIAL_BUTTON = 8;

const setUp = async (weapon: string, ammunition: string) => {
    const scene = await Scene.create({ seed: 109 });
    scene.placePlayer({
        at: PLAYER,
        skills: { ranged: 99, hitpoints: 99, defence: 99 },
        equipment: { main_hand: gameId(weapon), quiver: { itemId: gameId(ammunition), amount: 50 } },
        settings: { autoRetaliateEnabled: false },
    });
    scene.removeNpcsInView(PLAYER);
    const goblin = (await scene.spawnNpc('rs:goblin', GOBLIN, 'WEST', { respawn: false })).worldIndex;
    const { player, time } = await scene.begin();
    return { scene, player, time, goblin };
};
const shots = (seen: Observation[]) => seen.filter(({ type }) => type === 'message.CreateProjectile');
const heard = (seen: Observation[], sound: number) => seen.some(({ type, soundId }) => type === 'message.PlaySound' && soundId === sound);

describe.each([
    ['the Dorgeshuun crossbow', 'rs:dorgeshuun_c_bow', 'rs:bone_bolts', { animation: 4230, travel: 696, sound: 1081 }],
    ["Karil's crossbow", 'rs:karils_crossbow', 'rs:bolt_rack', { animation: 2075, travel: 27, sound: 2695 }],
    ['the blurite crossbow', 'rs:blurite_c_bow', 'rs:blurite_bolt', { animation: 4230, travel: 27, sound: 2695 }],
    // Refused until 27 December 2026: their gems stood on a harder metal than Jagex's manual (2733) puts them on
    ['the adamantite crossbow', 'rs:adamant_crossbow', 'rs:diamond_bolts', { animation: 4230, travel: 27, sound: 2695 }],
    ['the mithril crossbow', 'rs:mithril_crossbow', 'rs:emerald_bolt', { animation: 4230, travel: 27, sound: 2695 }],
])('%s', (_name, weapon, ammunition, expected) => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        const set = await setUp(weapon, ammunition);
        scene = set.scene;
        await clickInView(set.player, set.time, `npc:${set.goblin}`, 'Attack');
        seen = (await set.time.advance(4)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('fires its bolt, with its own animation and sound and nothing at the bow', () => {
        expect(shots(seen).map(({ gfxId }) => Number(gfxId))).toContain(expected.travel);
        expect(seen.some(({ type, id }) => type === 'self.animation' && id === expected.animation)).toBe(true);
        expect(heard(seen, expected.sound)).toBe(true);
        expect(seen.filter(({ type }) => type === 'self.graphic')).toEqual([]);
    });
});

describe('bone bolts', () => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        const set = await setUp('rs:rune_crossbow', 'rs:bone_bolts');
        scene = set.scene;
        await clickInView(set.player, set.time, `npc:${set.goblin}`, 'Attack');
        seen = (await set.time.advance(4)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('are for the Dorgeshuun crossbow alone', () => {
        expect(seen.some(({ type, message }) => type === 'message.ReceiveChatboxMessage' && message === CANT_USE)).toBe(true);
        expect(shots(seen)).toEqual([]);
    });
});

/** Snipe, the Dorgeshuun crossbow's special, as recorded in OSRS (75). */
describe('Snipe', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let goblin: number;
    let seen: Observation[];
    let defence: number;
    const defenceNow = () => scene.truth().npcs.find(npc => npc.index === goblin)!.skills.defence;

    beforeAll(async () => {
        ({ scene, player, time, goblin } = await setUp('rs:dorgeshuun_c_bow', 'rs:bone_bolts'));
        defence = defenceNow();
        await player.openTab(0);
        await time.advance(1);
        await player.click(`widget:${(CROSSBOW_TAB << 16) | SPECIAL_BUTTON}`);
        await clickInView(player, time, `npc:${goblin}`, 'Attack');
        seen = (await time.until({ observation: 'npc.hit', where: { index: goblin }, maxTicks: 12 })).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the bolt, the graphic, the animation and the sound recorded, for three quarters of the bar', async () => {
        expect((await player.animation(4199)).exists).toBe(true);
        expect(shots(seen).map(({ gfxId }) => Number(gfxId))).toEqual([698]);
        expect(seen.some(({ type, id }) => type === 'self.graphic' && id === 705)).toBe(true);
        expect(seen.some(({ type, id }) => type === 'self.animation' && id === 4199)).toBe(true);
        expect(heard(seen, 1080)).toBe(true);
        expect((await player.varp(SPECIAL_ENERGY_VARP)).value).toBe(250);
    });

    it('lowers Defence by the damage it dealt', () => {
        const dealt = Number(seen.find(({ type, index }) => type === 'npc.hit' && index === goblin)!.damage);
        expect(defenceNow()).toBe(Math.max(0, defence - dealt));
    });
});
