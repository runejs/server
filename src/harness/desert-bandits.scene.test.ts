import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { inMultiwayArea } from '@plugins/combat/core/areas';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The bandits of the Kharidian desert stand by one another: who strikes one has the rest of those near him upon them as he strikes back, all at
 * once, for the camp is multi-way (OSRS 1757, t20253 to t20260; tip.it, monster 737, 12 October 2006).
 */
describe('the bandit camp of the desert', () => {
    const HERE = { x: 3168, y: 2978 };
    const CRY = 'You picked the wrong place to start trouble!';
    const [STABS, BLOCKS] = [386, 388];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1926 });
        scene.placePlayer({
            at: HERE,
            skills: { hitpoints: 99, defence: 99, attack: 1, strength: 1 },
            settings: { autoRetaliateEnabled: false },
        });
        scene.removeNpcsInView(HERE);
        ({ player, time } = await scene.begin());
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is multi-way, and all near one who is struck come to his help as he strikes back, but nobody from further off', async () => {
        expect(inMultiwayArea(self().position)).toBe(true);
        const stands = async (dx: number, dy: number): Promise<Npc> =>
            scene.world.spawnNpc('rs:bandit:1926', new Position(HERE.x + dx, HERE.y + dy, 0), 'WEST', 0, null, { respawn: false });
        const struck = await stands(1, 0);
        const near = [await stands(1, 3), await stands(-2, -1)];
        const far = await stands(1, 8);
        await time.advance(8);
        // Nobody is set upon who strikes none of them and wears no god's sign
        expect([struck, ...near, far].map(npc => combatStateOf(npc).target)).toEqual([null, null, null, null]);

        await clickInView(player, time, `npc:${struck.worldIndex}`, 'Attack');
        const seen: Observation[] = [];
        for (let tick = 0; tick < 24; tick++) {
            self().skills.setLevel('hitpoints', 99);
            struck.skills.setLevel('hitpoints', 50);
            seen.push(...(await time.advance(1)).observations);
        }
        const said = (npc: Npc) => seen.filter(({ type, index }) => type === 'npc.chat' && index === npc.worldIndex);
        const moves = (npc: Npc, id: number) =>
            seen.filter(({ type, index, animation }) => type === 'npc.animation' && index === npc.worldIndex && Number(animation) === id);
        for (const helper of near) {
            expect(said(helper).map(({ text }) => text)).toEqual([CRY]);
            expect(moves(helper, STABS).length).toBeGreaterThanOrEqual(3);
            // In the tick of the struck one's first blow, or the next
            const late = said(helper)[0].tick - moves(struck, STABS)[0].tick;
            expect([0, 1]).toContain(late);
        }
        expect(said(struck)).toEqual([]);
        expect(moves(struck, BLOCKS).length).toBeGreaterThan(0);
        expect(said(far)).toEqual([]);
        expect(combatStateOf(far).target).toBeNull();
    }, 240_000);
});
