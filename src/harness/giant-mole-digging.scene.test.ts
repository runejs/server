import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import { PLACES } from '@plugins/world/mole-hole/giant-mole.plugin';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Giant Mole digging away (world/mole-hole/giant-mole.plugin.ts, needs-source NS-64), in the Mole Hole: never above half
 * health; below it, some blow has her go down (3314), and she is somewhere else three ticks on, out of sight, up again
 * (3315) a tick after that, and fights whoever finds her there.
 */
const [DOWN, UP, STRIKE] = [3314, 3315, 3312];
const [CANDLE, LIT_CANDLE, LIT_LANTERN] = [36, 33, 4550];
const MUD = 226;
const BLOWS = 40;

const mole = (): Npc => activeWorld.npcList.find(npc => npc?.exists && npc.key === 'rs:giant_mole') as Npc;
const apart = (a: Position, b: Position): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

describe('the Giant Mole struck in her hole', () => {
    let scene: Scene;
    let time: Lockstep;
    let me: Player;
    let animations: number[];
    let dugAboveHalf: boolean;
    let blowsToDig: number;
    let down: { from: Position; movedAfter: number; to: Position; upAfter: number };
    let foughtThere: boolean;

    /** Strikes her for one, and watches a tick; returns what was seen. */
    const strike = async (her: Npc): Promise<Observation[]> => {
        queueHit(her, { source: me, damage: 1, kind: 'hit', combatType: 'melee', delay: 0 });
        return (await time.advance(1)).observations;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 659, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 1757, y: 5189 }, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
        ({ time } = await scene.begin());
        me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 5000);
        const her = mole();
        animations = [];
        const { playAnimation } = her;
        her.playAnimation = ((animation: number | { id: number }) => {
            animations.push(typeof animation === 'number' ? animation : animation.id);
            return playAnimation.call(her, animation as number);
        }) as typeof her.playAnimation;

        for (let i = 0; i < BLOWS; i++) await strike(her);
        dugAboveHalf = animations.includes(DOWN);

        blowsToDig = 0;
        while (!animations.includes(DOWN) && blowsToDig < 100) {
            setHitpoints(her, 90);
            await strike(her);
            blowsToDig++;
        }
        const from = her.position.copy();
        let movedAfter = 0;
        while (apart(her.position, from) < 5 && movedAfter < 10) {
            await time.advance(1);
            movedAfter++;
        }
        let upAfter = movedAfter;
        while (!animations.includes(UP) && upAfter < 12) {
            await time.advance(1);
            upAfter++;
        }
        down = { from, movedAfter, to: her.position.copy(), upAfter };

        // Found again where she came up, she fights there
        me.teleport(new Position(her.position.x - 1, her.position.y));
        await time.advance(2);
        setHitpoints(her, 200);
        animations.length = 0;
        await strike(her);
        await time.advance(8);
        foughtThere = animations.includes(STRIKE) && apart(her.position, down.to) <= 2 && hitpointsOf(her) > 0;
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('stays to fight above half health', () => {
        expect(dugAboveHalf).toBe(false);
    });

    it('digs away below it, out of sight three ticks on and up a tick later', () => {
        expect(blowsToDig).toBeLessThan(40);
        // Counted in the server's own state, a tick ahead of what the player sees: the third tick and the fourth
        expect(down.movedAfter).toBe(2);
        expect(down.upAfter).toBe(3);
        expect(PLACES.some(place => apart(place, down.to) === 0)).toBe(true);
        expect(apart(down.from, down.to)).toBeGreaterThan(15);
    });

    it('fights whoever finds her there', () => {
        expect(foughtThere).toBe(true);
    });

    it('comes up only where there is room for her', () => {
        const BLOCKED = 0x1280100 | 0x200000;
        const cramped = PLACES.filter(({ x, y }) =>
            [0, 1, 2].some(dx => [0, 1, 2].some(dy => (mole().pathfinding.tileFlags(x + dx, y + dy, 0) & BLOCKED) !== 0)),
        );
        expect(cramped).toEqual([]);
    });
});

describe('the mud she throws', () => {
    it('runs down the screen of one beside her, and puts out a candle but not a lantern', async () => {
        const scene = await Scene.create({ seed: 660, leaveOutNpcSpawns: [] });
        try {
            scene.placePlayer({
                at: { x: 1757, y: 5189 },
                skills: { hitpoints: 99 },
                inventory: [LIT_CANDLE, LIT_LANTERN],
                settings: { autoRetaliateEnabled: false },
            });
            const { player, time } = await scene.begin();
            const me = scene.world.findPlayer(scene.username)!;
            me.skills.setLevel('hitpoints', 5000);
            const her = mole();
            const said: string[] = [];
            const shown = new Set<number | null>();
            for (let blow = 0; blow < 400 && !shown.has(MUD); blow++) {
                me.teleport(new Position(her.position.x - 1, her.position.y));
                setHitpoints(her, 90);
                queueHit(her, { source: me, damage: 1, kind: 'hit', combatType: 'melee', delay: 0 });
                const seen = (await time.advance(1)).observations;
                said.push(...seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message)));
                shown.add((await player.look(0)).interfaces.walkable);
            }
            expect(shown.has(MUD)).toBe(true);
            expect(said).toContain('Your candle seems to have been extinguished by the mud.');
            expect(me.inventory.items.slice(0, 2).map(item => item?.itemId)).toEqual([CANDLE, LIT_LANTERN]);
            let ticks = 0;
            for (; ticks < 10 && (await player.look(0)).interfaces.walkable === MUD; ticks++) {
                await time.advance(1);
            }
            expect(ticks).toBe(2);
        } finally {
            await scene.destroy();
        }
    }, 240_000);
});
