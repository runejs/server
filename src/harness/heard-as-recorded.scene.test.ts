import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { farmOf, showsAll } from '@plugins/skills/farming/acts';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { countedFromFirst, writesDown } from './util/listen';

/**
 * Acts as the client hears them, tick by tick, beside OSRS's recordings of the same (plans/server/review/live-acts-sounds.md): the lists
 * are the recordings'.
 */
describe('heard as recorded', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;
    const goTo = async (x: number, y: number): Promise<void> => {
        me().teleport(new Position(x, y, 0), true, true);
        await time.advance(3);
    };
    const fighter = async (key: string, x: number): Promise<Npc> => {
        const npc = await scene.world.spawnNpc(key, new Position(x, me().position.y, 0), 'WEST', 0, undefined, { respawn: false });
        me().skills.setLevel('hitpoints', 2000);
        turnOn(npc, me());
        return npc;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 440 });
        scene.placePlayer({
            at: { x: 3449, y: 3472 },
            skills: { farming: 99, agility: 60, defence: 99, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('picks mushrooms, one every three ticks (1846, tick 10710)', async () => {
        const patch = { id: 8337, x: 3451, y: 3472 };
        farmOf(me()).patches[`rs:object/${patch.id}`] = { weeds: 0, stage: 6, crop: 'bittercap mushroom', lives: 3 };
        showsAll(me());
        await time.advance(2);
        await clickInView(player, time, `object:${patch.id}@${patch.x},${patch.y}`, 'Pick');
        const heard = countedFromFirst(await writesDown(time, 14), ['moves 2292', '2437', '2581']);
        expect(heard.slice(0, 4)).toEqual([
            [0, '2437'],
            [0, 'moves 2292'],
            [3, '2437'],
            [3, 'moves 2292'],
        ]);
        expect(heard.some(([, what]) => what === '2581')).toBe(false);
    }, 120_000);

    it('goes down the death slide by the teeth (1858, tick 15995)', async () => {
        await goTo(3529, 9911);
        await clickInView(player, time, 'object:5139@3528,9911', 'Teeth-grip');
        expect(countedFromFirst(await writesDown(time, 20), ['moves 1601', '1933', 'moves 1602', '1934:15', '1935'])).toEqual([
            [0, '1933'],
            [0, 'moves 1601'],
            [2, '1934:15'],
            [2, 'moves 1602'],
            [8, '1935'],
        ]);
    }, 120_000);

    it('has Tok-Xil shoot its spines fifteen cycles late (828 of 828)', async () => {
        await goTo(3222, 3218);
        const xil = await fighter('rs:tok_xil', 3228);
        const heard = (await writesDown(time, 14)).map(([, what]) => what);
        xil.despawn();
        expect(heard.filter(what => what.startsWith('601')).length).toBeGreaterThan(1);
        expect(heard).not.toContain('601');
    }, 120_000);

    it('hears a Yt-MejKot heal whom it fights beside (133 of 133)', async () => {
        await goTo(3222, 3218);
        const kot = await fighter('rs:yt_mejkot', 3223);
        setHitpoints(kot, 20);
        const heard = (await writesDown(time, 20)).map(([, what]) => what);
        kot.despawn();
        expect(heard).toContain('608');
        expect(heard).toContain('167');
    }, 120_000);
});
