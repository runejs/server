import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Two a new player meets in the first hour (first-day.md): Diango, and Gnome Air's pilot. */
describe('Diango and Gnome Air', () => {
    const SHOP = 300;
    const ITEM_RETURN = 468;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let diango: Npc;
    let pilot: Npc;
    let crashed: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;

    const talkTo = async (npc: Npc, choices: string[]): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, choices, 120);
    };
    const screen = async (widget: number): Promise<string> => {
        for (let tick = 0; tick < 8 && (await player.look(0)).interfaces.screen !== widget; tick++) {
            await time.advance(1);
        }
        expect((await player.look(0)).interfaces.screen).toBe(widget);
        return ((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text ?? '').join(' ');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 124 });
        diango = await scene.spawnNpc('rs:diango', { x: 3316, y: 3433 }, 'SOUTH');
        crashed = await scene.spawnNpc('rs:gnome_pilot', { x: 3321, y: 3431 }, 'SOUTH');
        // As he stands by Al Kharid's glider, far from any wreck
        pilot = await scene.spawnNpc('rs:captain_dalbur', { x: 3284, y: 3212 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3318, y: 3431 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has Diango tell of his plates, sell his toys, and look for holiday items', async () => {
        expect(await talkTo(diango, ['Spinning plates?'])).toContain("it's just a plate with a dragon on it!");
        expect(await screen(SHOP)).toContain("Diango's Toy Store");
        expect(await talkTo(diango, ["I'd like to check holiday items please!"])).toContain("let me just see what you're missing.");
        expect(await screen(ITEM_RETURN)).toContain('Diango Item Return');
        expect(await talkTo(diango, ["I'm fine, thanks."])).toContain("I'm fine, thanks.");
        expect((await player.look(0)).interfaces.screen).toBeNull();
    });

    it('has a pilot by a wreck say little about it', async () => {
        expect(await talkTo(crashed, [])).toContain("Call it 'creative landing'.");
    });

    it('has the pilot at Al Kharid answer one question after another, but fly no human', async () => {
        self().teleport(self().position.copy().setX(3284).setY(3209));
        await time.advance(3);
        const said = await talkTo(pilot, ["What's Gnome Air?", 'Where can you take me?', "I'll leave you to it."]);
        expect(said).toContain('Welcome to Gnome Air!');
        expect(said).toContain("it's the only real airline in RuneScape.");
        expect(said).toContain('Glough has ordered that I only take gnomes on Gnome Air.');
        expect(await player.interfaces().then(({ interfaces }) => interfaces.chatbox)).toBeNull();
    });
});
