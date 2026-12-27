import type { Npc } from '@engine/world/actor/npc';
import { ANTI_DRAGON_SHIELD } from '@plugins/combat/core/dragonfire';
import { turnOn } from '@plugins/combat/core/turn-on';
import { activatePrayer, prayerByKey } from '@plugins/combat/prayer/prayers';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The King Black Dragon in his lair (world/kbd-lair, needs-source NS-60): claws, bites and four breaths, each flying (393 to
 * 396); what each does at most to a player with nothing, with an anti-dragon shield and under Protect from Magic; the poison,
 * the freeze and the shock; and the lever in and out.
 */
const LAIR = { x: 2269, y: 4697 };
const FIRE = 393;
const OTHERS = [394, 395, 396];
const EFFECT_LINES = ["You're shocked and weakened!", "You've been frozen!"];

interface Fight {
    scene: Scene;
    seen: Observation[];
}
const said = (seen: Observation[]) =>
    seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => ({ tick: o.tick, text: String(o.message) }));
const flights = (seen: Observation[]) => seen.filter(o => o.type === 'message.CreateProjectile').map(o => Number(o.gfxId));
const hits = (seen: Observation[]) => seen.filter(o => o.type === 'self.hit').map(o => Number(o.damage));

/**
 * He fights a player who does nothing back, for so many ticks: one with no protection beside him, one with some four tiles
 * off, and he held where he is, so that all he does there is breathe.
 */
const fight = async (seed: number, ticks: number, guard: 'nothing' | 'shield' | 'prayer'): Promise<Fight> => {
    const scene = await Scene.create({ seed });
    scene.placePlayer({
        at: { x: LAIR.x - (guard === 'nothing' ? 1 : 4), y: LAIR.y + 2 },
        skills: { hitpoints: 99, prayer: 99 },
        equipment: guard === 'shield' ? { off_hand: { itemId: ANTI_DRAGON_SHIELD, amount: 1 } } : {},
        settings: { autoRetaliateEnabled: false },
    });
    const king = (await scene.spawnNpc('rs:king_black_dragon', LAIR, 'WEST', { respawn: false })) as Npc;
    const { time } = await scene.begin();
    const me = scene.world.findPlayer(scene.username)!;
    me.skills.setLevel('hitpoints', 60000);
    if (guard === 'prayer') activatePrayer(me, prayerByKey('protect_from_magic')!);
    if (guard !== 'nothing') king.freeze(30);
    // What he breathed as they came in lands first, at one who did not pray yet
    await time.advance(4);
    turnOn(king, me);
    const seen: Observation[] = [];
    for (let i = 0; i < ticks; i += 20) {
        seen.push(...(await time.advance(20)).observations);
        me.skills.setLevel('prayer', 99);
        if (guard !== 'nothing') king.freeze(30);
    }
    return { scene, seen };
};

describe('the King Black Dragon at a player with no protection', () => {
    let fought: Fight;

    beforeAll(async () => {
        fought = await fight(661, 400, 'nothing');
    }, 300_000);

    afterAll(async () => {
        await fought.scene.destroy();
    });

    it('claws, bites, and breathes all four, fire the most', () => {
        const animations = fought.seen.filter(o => o.type === 'npc.animation').map(o => Number(o.animation));
        for (const animation of [80, 91, 81, 82, 83, 84]) expect(animations).toContain(animation);
        const flown = flights(fought.seen);
        for (const breath of OTHERS) {
            expect(flown).toContain(breath);
            expect(flown.filter(each => each === FIRE).length).toBeGreaterThan(flown.filter(each => each === breath).length);
        }
    });

    it('hits past what a protected player takes, and no harder than 65', () => {
        expect(Math.max(...hits(fought.seen))).toBeGreaterThan(25);
        expect(Math.max(...hits(fought.seen))).toBeLessThanOrEqual(65);
    });

    it('says how each breath was taken, one line to a breath', () => {
        const lines = said(fought.seen);
        for (const text of [
            "You're horribly burnt by the dragon's fiery breath!",
            "You're zapped by the dragon's shocking breath!",
            ...EFFECT_LINES,
        ]) {
            expect(lines.map(line => line.text)).toContain(text);
        }
        const shocks = lines.filter(line => /zapped|shocked and weakened/.test(line.text)).map(line => line.tick);
        expect(new Set(shocks).size).toBe(shocks.length);
    });
});

describe.each([
    ['behind an anti-dragon shield', 'shield', 15, "Your shield absorbs most of the dragon's fiery breath!"],
    ['under Protect from Magic', 'prayer', 20, "Your prayers resist some of the dragon's fiery breath!"],
] as const)('the King Black Dragon at a player %s', (_name, guard, most, line) => {
    let fought: Fight;

    beforeAll(async () => {
        fought = await fight(673, 240, guard);
    }, 300_000);

    afterAll(async () => {
        await fought.scene.destroy();
    });

    it('still gets some of his breath through, and no more than that', () => {
        expect(fought.seen.some(o => o.type === 'npc.animation' && [80, 91].includes(Number(o.animation)))).toBe(false);
        const burnt = hits(fought.seen).filter(damage => damage > 0);
        expect(burnt.length).toBeGreaterThan(5);
        expect(Math.max(...burnt)).toBeLessThanOrEqual(most);
        expect(said(fought.seen).map(each => each.text)).toContain(line);
        expect(said(fought.seen).some(each => each.text.startsWith("You're horribly burnt"))).toBe(false);
    });

    it(guard === 'shield' ? 'is kept from poison, frost and shock' : 'is not kept from frost and shock', () => {
        const effects = said(fought.seen).filter(each => EFFECT_LINES.includes(each.text));
        if (guard === 'shield') {
            expect(effects).toEqual([]);
        } else {
            expect(effects.length).toBeGreaterThan(0);
        }
    });
});

describe("the levers of the King Black Dragon's lair", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const pull = async (id: number): Promise<{ at: { x: number; y: number }; lines: string[] }> => {
        const lever = (await player.look(6)).entities.find(entity => entity.type === 'object' && entity.id === id)!;
        await player.click(lever.ref, 'Pull');
        const { observations } = await time.advance(12);
        return { at: scene.truth().player.position, lines: said(observations).map(line => line.text) };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 677 });
        scene.placePlayer({ at: { x: 3067, y: 10254 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('take a player in and out, and say so', async () => {
        const into = await pull(1816);
        expect(into.at).toEqual(expect.objectContaining({ x: 2271, y: 4680 }));
        expect(into.lines).toEqual(expect.arrayContaining(['You pull the lever...', "...And teleport into the Dragon's Lair."]));
        const out = await pull(1817);
        expect(out.at).toEqual(expect.objectContaining({ x: 3067, y: 10254 }));
        expect(out.lines).toContain("...And teleport out of the Dragon's Lair.");
    });
});

describe('a player he has frozen', () => {
    let scene: Scene;
    let lines: string[];
    let stayed: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 683 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        // Nobody to stand where the player clicks
        scene.removeNpcsInView({ x: 3222, y: 3218 });
        const { player, time } = await scene.begin();
        await time.advance(2);
        const me = scene.world.findPlayer(scene.username)!;
        const from = me.position.copy();
        me.freeze(10, "You're frozen and can't move!");
        await player.walkTo(3222, 3220);
        await time.advance(3);
        lines = (await player.look(0)).chat.map(line => line.text);
        stayed = me.position.equals(from);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("is told so when they try to walk, in his words and not a binding spell's", () => {
        expect(lines).toContain("You're frozen and can't move!");
        expect(lines).not.toContain('A magical force stops you from moving.');
        expect(stayed).toBe(true);
    });
});
