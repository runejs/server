import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Ice arrows, shot at a goblin: a maple bow is too weak for them, a yew bow fires them with a look of their own. And a creature that only they may be
 * shot at with (the Fire Warrior of Lesarkus): whoever begins with them and changes to other arrows gets no further shot, for the change ends the fight.
 */
describe('ice arrows', () => {
    const ICE_ARROWS = 78;
    const RUNE_ARROW = 892;
    const MAPLE_SHORTBOW = 853;
    const YEW_SHORTBOW = 857;
    const SHOOT = 426;
    const REFUSED = 'Only arrows of ice.';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;
    const goblin = () => scene.world.npcList.find(npc => npc?.key === 'rs:goblin')!;

    /** So many ticks of what the client is told, the goblin kept alive. */
    const watch = async (ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            setHitpoints(goblin(), 200);
            seen.push(...((await time.advance(1)).observations as Observation[]));
        }
        return seen;
    };
    const shots = (seen: Observation[]) => seen.filter(({ type, id }) => type === 'self.animation' && id === SHOOT).length;
    const said = (seen: Observation[]) => seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => message);
    const attack = async (): Promise<void> => {
        const { ref } = (await player.look(8)).entities.find(({ type, name }) => type === 'npc' && name === 'Goblin')!;
        await player.click(ref, 'Attack');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 78 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { ranged: 60, hitpoints: 99, defence: 99 },
            settings: { autoRetaliateEnabled: false },
            equipment: { main_hand: MAPLE_SHORTBOW, quiver: { itemId: ICE_ARROWS, amount: 50 } },
            inventory: [YEW_SHORTBOW, { itemId: RUNE_ARROW, amount: 50 }],
        });
        await scene.spawnNpc('rs:goblin', { x: 3222, y: 3223 });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        setAttackRule('ice-arrows-scene', () => undefined);
        await scene?.destroy();
    });

    it('are too strong for a maple bow', async () => {
        await attack();
        const seen = await watch(6);
        expect(shots(seen)).toBe(0);
        expect(said(seen)).toContain("Your bow isn't powerful enough for those arrows.");
        expect(me().getEquippedItem('quiver')?.amount).toBe(50);
    }, 120_000);

    it('fly from a yew bow with a look of their own', async () => {
        await player.click('item:0', 'Wield');
        await time.advance(1);
        await attack();
        const seen = await watch(10);
        expect(shots(seen)).toBeGreaterThan(1);
        expect(seen.some(({ type, id }) => type === 'self.graphic' && id === 25)).toBe(true);
    }, 120_000);

    it('changed for others in the middle of the fight, against one that only they may be shot at with: it ends, and is not begun again', async () => {
        setAttackRule('ice-arrows-scene', (shooter, _target, _means, moment) => {
            if (shooter.getEquippedItem('quiver')?.itemId === ICE_ARROWS) {
                return undefined;
            }
            return `${REFUSED} (${moment})`;
        });
        await attack();
        expect(shots(await watch(6))).toBeGreaterThan(0);
        // The click on the arrows ends the fight by itself: nothing is asked, and nothing said
        await player.click('item:1', 'Wield');
        const changed = await watch(12);
        expect(me().getEquippedItem('quiver')?.itemId).toBe(RUNE_ARROW);
        expect(shots(changed)).toBe(0);
        expect(said(changed).filter(line => String(line).startsWith(REFUSED))).toEqual([]);
        await attack();
        const again = await watch(6);
        expect(shots(again)).toBe(0);
        expect(said(again)).toContain(`${REFUSED} (click)`);
    }, 120_000);
});
