import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { combatStateOf, hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import { activatePrayer, deactivateAllPrayers, prayerByKey } from '@plugins/combat/prayer/prayers';
import { HEALERS_COME_AT } from '@plugins/minigames/tzhaar/waves';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * TzTok-Jad and his healers (minigames/tzhaar/jad.plugin.ts), in the Fight Cave. Jagex's manual, article 1991: "It is vital to your
 * survival that you learn quickly how to identify the attacks, so you can 'protect' against the attack in time."
 */
const HIM = { x: 2398, y: 5086 };
/** His fire flies 50 of the client's cycles this far: the ground goes by its whole ticks (39 recorded shots, 26 to 114 cycles). */
const AFAR = { x: HIM.x - 4, y: HIM.y };
const [REARS_UP, SLAMS, BITES] = [2656, 2652, 2655];
const PRAYER_AGAINST: Record<number, string> = { [REARS_UP]: 'protect_from_magic', [SLAMS]: 'protect_from_missiles' };

const pray = (player: Player, key: string | null): void => {
    deactivateAllPrayers(player);
    if (key) {
        activatePrayer(player, prayerByKey(key)!);
    }
};

describe('TzTok-Jad', () => {
    let scene: Scene;
    let time: Lockstep;
    let jad: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const healers = (): Npc[] => scene.world.npcList.filter(npc => npc?.exists && npc.key === 'rs:yt_hurkot');

    const begin = async (at: { x: number; y: number }): Promise<void> => {
        scene = await Scene.create({ seed: 961 });
        const skills = { attack: 99, defence: 1, magic: 1, prayer: 99, hitpoints: 99 };
        scene.placePlayer({ at, skills, settings: { autoRetaliateEnabled: false } });
        jad = (await scene.spawnNpc('rs:tztok_jad', HIM, 'SOUTH', { respawn: false })) as Npc;
        ({ time } = await scene.begin());
        self().skills.setLevel('hitpoints', 50_000);
    };

    afterEach(async () => {
        await scene.destroy();
    });

    /** His attacks over so many ticks, each with what it did; the right prayer is lit so many ticks after he shows it. */
    const fight = async (ticks: number, litAfter: number | null): Promise<{ kind: number; at: number; landed: Observation[] }[]> => {
        const attacks: { kind: number; at: number; landed: Observation[] }[] = [];
        turnOn(jad, self());
        for (let tick = 0; tick < ticks; tick++) {
            const last = attacks.at(-1);
            if (last && litAfter !== null && scene.world.currentTick === last.at + litAfter - 1) {
                pray(self(), PRAYER_AGAINST[last.kind]);
            } else if (last && scene.world.currentTick === last.at + 6) {
                pray(self(), null);
            }
            for (const seen of (await time.advance(1)).observations) {
                const kind = Number(seen.animation);
                if (seen.type === 'npc.animation' && seen.index === jad.worldIndex && [REARS_UP, SLAMS, BITES].includes(kind)) {
                    attacks.push({ kind, at: Number(seen.tick), landed: [] });
                } else if (seen.type === 'self.hit') {
                    attacks.at(-1)?.landed.push(seen);
                }
            }
        }
        // The last may still be on its way
        return attacks.slice(0, -1);
    };

    it('shows which attack is coming, magic or ranged, every eight ticks, and lands it as recorded', async () => {
        await begin(AFAR);
        const attacks = await fight(120, null);
        expect(new Set(attacks.map(({ kind }) => kind))).toEqual(new Set([REARS_UP, SLAMS]));
        expect(new Set(attacks.slice(1).map(({ at }, index) => at - attacks[index].at))).toEqual(new Set([8]));
        for (const { kind, at, landed } of attacks) {
            expect(landed).toHaveLength(1);
            expect(Number(landed[0].tick) - at).toBe(kind === SLAMS ? 5 : 4);
        }
        expect(Math.max(...attacks.map(({ landed }) => Number(landed[0].damage)))).toBeGreaterThan(50);
    }, 240_000);

    it('is stopped by the right prayer lit two ticks after he shows it', async () => {
        await begin(AFAR);
        const attacks = await fight(120, 2);
        expect(attacks.length).toBeGreaterThan(10);
        expect(attacks.flatMap(({ landed }) => landed.map(({ damage }) => Number(damage))).filter(Boolean)).toEqual([]);
    }, 240_000);

    it('is not stopped by one lit when it has left him', async () => {
        await begin(AFAR);
        const attacks = await fight(120, 4);
        expect(Math.max(...attacks.flatMap(({ landed }) => landed.map(({ damage }) => Number(damage))))).toBeGreaterThan(50);
    }, 240_000);

    it('bites one who stands next to him, and is ready again after four ticks', async () => {
        await begin({ x: HIM.x - 1, y: HIM.y + 2 });
        const attacks = await fight(160, null);
        const bites = attacks.filter(({ kind }) => kind === BITES);
        expect(bites.length).toBeGreaterThan(2);
        for (const bite of bites) {
            const next = attacks[attacks.indexOf(bite) + 1];
            expect(!next || next.at - bite.at === 4).toBe(true);
        }
    }, 240_000);

    it('below 150 of his 250 has four healers come, who heal him till they are struck, and who come again', async () => {
        await begin(AFAR);
        setHitpoints(jad, 154);
        dealDamage(jad, { damage: 4, source: self() });
        await time.advance(2);
        expect(healers()).toEqual([]);
        dealDamage(jad, { damage: 1, source: self() });
        await time.advance(1);
        const came = healers();
        expect(came).toHaveLength(4);
        for (const [index, { x, y }] of HEALERS_COME_AT.entries()) {
            const { initialPosition: at } = came[index];
            expect(Math.max(Math.abs(at.x - x), Math.abs(at.y - y))).toBeLessThanOrEqual(1);
        }
        await time.advance(40);
        const healed = hitpointsOf(jad);
        expect(healed).toBeGreaterThan(169);
        // Struck, each leaves him and turns on the player
        for (const healer of came) {
            dealDamage(healer, { damage: 1, source: self() });
        }
        await time.advance(3);
        expect(came.map(healer => combatStateOf(healer).target === self())).toEqual([true, true, true, true]);
        const left = hitpointsOf(jad);
        await time.advance(10);
        expect(hitpointsOf(jad)).toBe(left);
        // At the player they heal each other, five at a time, now and then in place of a blow
        came.forEach(healer => setHitpoints(healer, 10));
        const heard = jest.spyOn(self().outgoingPackets, 'playSound');
        const all = (): number => came.reduce((sum, healer) => sum + hitpointsOf(healer), 0);
        await time.advance(80);
        const heals = heard.mock.calls.filter(([id]) => id === 167).length;
        heard.mockRestore();
        expect(heals).toBeGreaterThan(3);
        // Their own mending by the minute is a point each at most
        expect(all() - 40 - 5 * heals).toBeGreaterThanOrEqual(0);
        expect(all() - 40 - 5 * heals).toBeLessThanOrEqual(4);
    }, 240_000);
});
