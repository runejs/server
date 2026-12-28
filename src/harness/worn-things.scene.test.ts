import { findItem, findNpc } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import { resolveSwing } from '@plugins/combat/core/rolls';
import { shoot } from '@plugins/combat/core/strategies/ranged';
import { SLAYER_KEY, countsFor } from '@plugins/skills/slayer/slayer';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';

const AT = { x: 3222, y: 3218 };
const ALL = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99 };
const id = (key: string): number => findItem(key)!.gameId;
const lines = (seen: Observation[]): string[] => seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));

/** What is worn and does something (plans/server/review/worn-things-that-do.md). */
describe('worn things that do something', () => {
    let scene: Scene;
    let time: Lockstep;
    const foes = new Map<string, Npc>();
    const self = () => scene.world.findPlayer(scene.username)!;
    const wear = (slot: 'head' | 'neck' | 'ring' | 'feet' | 'main_hand' | 'quiver', key: string | null, amount = 1): void => {
        self().equipment.set(equipmentIndex(slot), key ? { itemId: id(key), amount } : null);
        self().equipmentChanged();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 8901 });
        scene.placePlayer({ at: AT, skills: ALL, settings: { autoRetaliateEnabled: false } });
        scene.removeNpcsInView(AT);
        for (const [place, foe] of ['rs:goblin', 'rs:skeleton', 'rs:ghoul'].entries()) {
            foes.set(foe, (await scene.spawnNpc(foe, { x: AT.x + 5, y: AT.y + place }, 'WEST', { respawn: false })) as Npc);
        }
        ({ time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** The most of many blows that cannot miss, of a swing that would hit up to 20. */
    const hardest = async (foe: string): Promise<number> => {
        const swing = { attackRoll: 1, maxHit: 20, attackType: 'slash' as const, stance: 'aggressive' as const };
        const hits: number[] = [];
        for (let blow = 0; blow < 500; blow++) {
            hits.push((await resolveSwing(self(), foes.get(foe)!, swing, 'melee', 0, { guaranteed: true })).damage);
        }
        return Math.max(...hits);
    };

    it('a black mask, charged or not, strikes the Slayer assignment 15 in the hundred harder, and nobody else', async () => {
        const task = 'skeletons';
        expect(countsFor(task, 'rs:skeleton')).toBe(true);
        self().savedMetadata[SLAYER_KEY] = { task, remaining: 10, master: 'turael' };
        expect(await hardest('rs:skeleton')).toBe(20);
        for (const mask of ['rs:black_mask', 'rs:black_mask:10']) {
            wear('head', mask);
            expect([await hardest('rs:skeleton'), await hardest('rs:goblin')]).toEqual([23, 20]);
        }
        // Not on top of the amulet's
        wear('neck', 'rs:salve_amulet');
        expect(await hardest('rs:skeleton')).toBe(23);
        wear('head', null);
        expect(await hardest('rs:ghoul')).toBe(23);
        wear('neck', null);
        delete self().savedMetadata[SLAYER_KEY];
    }, 120_000);

    it("spends a mask's ten spells on whoever attacks its wearer, each lowering their Defence, and is a mask still", async () => {
        const goblin = foes.get('rs:goblin')!;
        const natural = goblin.skills.defence.level;
        goblin.skills.setLevel('hitpoints', 5000);
        combatStateOf(goblin).maxHitpoints = 5000;
        const blows = async (from: Npc | 'self', count = 20): Promise<string[]> => {
            const [source, target] = from === 'self' ? [self(), goblin] : [from, self()];
            for (let blow = 0; blow < count; blow++) {
                queueHit(target, { source, damage: 0, kind: 'miss', combatType: 'melee', delay: 0 });
            }
            const said = lines((await time.advance(1)).observations).filter(line => line.startsWith('Your black mask'));
            setHitpoints(self(), 99);
            return said;
        };
        const never = async (from: Npc | 'self'): Promise<void> => {
            for (let round = 0; round < 10; round++) {
                expect(await blows(from)).toEqual([]);
            }
        };
        // Five tiles off and rooted there: no blow falls but those of this scene
        goblin.freeze(1000);
        wear('head', 'rs:black_mask:10');
        // Not by the wearer's own blows, nor by one half dead, nor by one it has weakened already
        await never('self');
        setHitpoints(goblin, 2499);
        await never(goblin);
        setHitpoints(goblin, 5000);
        goblin.skills.setLevel('defence', natural - 1);
        await never(goblin);

        const said: string[] = [];
        let lowest = natural;
        for (let round = 0; round < 60 && self().getEquippedItem('head')?.itemId !== id('rs:black_mask'); round++) {
            goblin.skills.setLevel('defence', natural);
            said.push(...(await blows(goblin)));
            lowest = Math.min(lowest, goblin.skills.defence.level);
        }
        expect(said).toEqual(
            [9, 8, 7, 6, 5, 4, 3, 2, 1, 'no'].map(left => `Your black mask startles your enemy, you have ${left} charges left.`),
        );
        expect(lowest).toBe(Math.max(0, natural - 3));
        expect(self().getEquippedItem('head')?.itemId).toBe(id('rs:black_mask'));
        wear('head', null);
    }, 240_000);

    it('takes four kilograms off with the boots of lightness', () => {
        wear('feet', null);
        const before = self().equipment.weight(true);
        wear('feet', 'rs:boots_of_lightness:89');
        expect(self().equipment.weight(true) - before).toBeCloseTo(-4);
        wear('feet', null);
    });

    it('lets a ruby bolt take a fifth of the foe for a tenth of the archer, shown and heard as it is shot', async () => {
        const goblin = foes.get('rs:goblin')!;
        wear('main_hand', 'rs:rune_crossbow');
        wear('quiver', 'rs:ruby_bolts_e', 1000);
        const shown = jest.spyOn(goblin, 'playGraphics');
        const showsTheRuby = () => shown.mock.calls.some(([graphic]) => (typeof graphic === 'number' ? graphic : graphic.id) === 754);
        const seen: Observation[] = [];
        let [mine, theirs] = [99, 1000];
        for (let shot = 0; shot < 300; shot++) {
            setHitpoints(self(), 99);
            setHitpoints(goblin, 1000);
            await shoot(self(), goblin);
            const { observations } = await time.advance(4);
            if (showsTheRuby()) {
                seen.push(...observations);
                [mine, theirs] = [hitpointsOf(self()), hitpointsOf(goblin)];
                break;
            }
        }
        shown.mockRestore();
        expect([99 - mine, 1000 - theirs]).toEqual([9, 200]);
        expect(seen.some(o => o.type === 'message.PlaySound' && Number(o.soundId) === 2911)).toBe(true);
    }, 300_000);
});

/** The desert's bandits and a symbol of Saradomin or Zamorak, in the camp's lodge (npcs/desert/bandits.plugin.ts). */
describe.each([
    ['nobody without a symbol', undefined, undefined],
    ["one with Saradomin's on", 'rs:holy_symbol', 'Time to die, Saradominist filth!'],
    ["one with Zamorak's on", 'rs:unholy_symbol', 'Prepare to suffer, Zamorakian scum!'],
] as const)("the desert's bandits set upon %s", (_name, symbol, cry) => {
    let scene: Scene;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1926, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: AT,
            skills: ALL,
            ...(symbol && { equipment: { neck: id(symbol) } }),
            settings: { autoRetaliateEnabled: false },
        });
        ({ time } = await scene.begin());
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 5000);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('with their cry', async () => {
        scene.world.findPlayer(scene.username)!.teleport(new Position(3161, 2985));
        const { observations } = await time.advance(40);
        const said = observations.filter(o => o.type === 'npc.chat').map(o => String(o.text));
        const me = scene.world.findPlayer(scene.username)!;
        const fighting = scene.world.npcList.filter(npc => npc && combatStateOf(npc).target === me);
        expect(findNpc('rs:bandit:1931')?.name).toBe('Bandit');
        if (cry === undefined) {
            expect([said, fighting.length]).toEqual([[], 0]);
            return;
        }
        expect(new Set(said)).toEqual(new Set([cry]));
        expect(fighting.length).toBeGreaterThan(1);
        expect(hitpointsOf(me)).toBeLessThan(5000);
    }, 120_000);
});
