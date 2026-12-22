import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Ardougne zoo's Monkey Minders, and the Tree Gnome Village's people as before its quest. */
describe('the zoo and the gnome village', () => {
    const SHOP = 300;
    const AT = { x: 3222, y: 3218 };
    const SPAWNS: [string, string, number, number][] = [
        ['minder', 'rs:monkey_minder', -3, 2],
        ['elkoy', 'rs:elkoy', 3, 2],
        ['elkoyInside', 'rs:elkoy:474', -3, -2],
        ['kalron', 'rs:kalron', 3, -2],
        ['remsai', 'rs:remsai', -2, 4],
        ['singer', 'rs:local_gnome:485', 2, 4],
        ['bolkoy', 'rs:bolkoy', -2, -4],
        ['montai', 'rs:commander_montai', 2, -4],
        ['tracker', 'rs:tracker_gnome_1', 0, 5],
        ['prisoner', 'rs:tracker_gnome_2', 0, -5],
        ['schepbur', 'rs:lieutenant_schepbur', 4, 0],
    ];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;

    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npcs[name].worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, choices, 160);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 41 });
        for (const [name, key, dx, dy] of SPAWNS) {
            npcs[name] = await scene.spawnNpc(key, { x: AT.x + dx, y: AT.y + dy }, 'SOUTH');
        }
        scene.placePlayer({ at: AT });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('has a Monkey Minder explain himself once, and then take questions at once', async () => {
        const first = await talkTo('minder', ['Why have the monkeys been multiplying?']);
        expect(first).toContain('We have newly been posted here.');
        expect(first).toContain('Your guess is as good as ours.');
        const second = await talkTo('minder', ['What are you going to do about the monkeys?']);
        expect(second).not.toContain('newly been posted');
        expect(second).toContain('Stranger things have happened in Ardougne.');
    });

    it('has the villagers say theirs', async () => {
        expect(await talkTo('elkoy')).toContain('welcome to our maze');
        expect(await talkTo('elkoyInside')).toContain('welcome to our village');
        expect(await talkTo('kalron')).toContain("I'm always getting lost.");
        expect(await talkTo('remsai')).toContain('We live in this maze for our protection.');
        expect(await talkTo('singer')).toContain('The gnome appears to be singing.');
        expect(await talkTo('bolkoy', ['No thank you.'])).toContain('Ok, maybe later.');
        await talkTo('bolkoy', ['What have you got?']);
        for (let tick = 0; tick < 8 && (await player.look(0)).interfaces.screen !== SHOP; tick++) {
            await time.advance(1);
        }
        expect((await player.look(0)).interfaces.screen).toBe(SHOP);
    });

    it('has the soldiers say theirs', async () => {
        expect(await talkTo('montai')).toContain("we're all doomed");
        expect(await talkTo('tracker')).toContain('trying to win a battle here');
        expect(await talkTo('prisoner')).toContain("I'll be dead gnome meat.");
        expect(await talkTo('schepbur')).toContain("that's hardly a regiment");
    });
});
