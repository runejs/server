import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The people of the Rogues' Den's lobby, stood where the world spawns put them: Martin Thwait trades only with the able, Emerald
 * Benedict banks, and the maze's doorway answers with Brian (the OSRS wiki's transcripts).
 */
describe("the Rogues' Den's people", () => {
    const FOUND = 'Yeah I know what you mean, found anything recently?';
    const HELP = 'and I might be able to help you out.';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let martin: Npc;
    let emerald: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const train = (thieving: number, agility: number) => {
        for (const [skill, level] of [
            ['thieving', thieving],
            ['agility', agility],
        ] as const) {
            self().skills[skill].exp = self().skills.getExpForLevel(level);
            self().skills.setLevel(skill, level);
        }
    };
    const use = async (npc: Npc, option: string, choices: string[] = []) => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(12)).entities.find(({ type, index }) => type === 'npc' && index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
        return talkThrough(player, time, choices);
    };
    /** The text on the screen that is open. */
    const shown = async () => {
        await time.advance(1);
        return ((await player.interfaces()).widgets.screen ?? []).filter(({ visible, text }) => visible && text).map(({ text }) => text);
    };
    const screen = async () => {
        await time.advance(1);
        return (await player.look(1)).interfaces.screen ?? null;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 100 });
        martin = await scene.spawnNpc('rs:martin_thwait', { x: 3048, y: 4975, level: 1 }, 'SOUTH');
        emerald = await scene.spawnNpc('rs:emerald_benedict', { x: 3044, y: 4975, level: 1 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3047, y: 4974, level: 1 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has Martin trade only with 50 Thieving and Agility, or 99 Thieving, boosts aside', async () => {
        train(49, 99);
        self().skills.setLevel('thieving', 60);
        expect(await use(martin, 'Trade')).toContain(`Train up your Thieving skill to at least 50 ${HELP}`);
        expect(await screen()).toBeNull();
        train(98, 49);
        const said = await use(martin, 'Talk-to', [FOUND]);
        expect(said).toContain("You know it's sometimes funny how things work out");
        expect(said).toContain(`Train up your Agility skill to at least 50 ${HELP}`);
        expect(said).not.toContain('skillcape');
        expect(await screen()).toBeNull();
        train(50, 50);
        await use(martin, 'Trade');
        expect(await shown()).toContain("Martin Thwait's Lost and Found.");
        train(99, 1);
        await use(martin, 'Talk-to', [FOUND]);
        expect(await shown()).toContain("Martin Thwait's Lost and Found.");
    });

    it('has Martin sell his cape to a master for 99,000', async () => {
        train(99, 1);
        self().inventory.clear();
        self().giveItem({ itemId: gameId('rs:coins'), amount: 100_000 });
        const said = await use(martin, 'Talk-to', ['Can you tell me about your skillcape?', 'Yes, please.']);
        expect(said).toContain('There you go! Enjoy.');
        expect(self().inventory.amount(gameId('rs:coins'))).toBe(1_000);
        expect(self().inventory.has(gameId('rs:thieving_cape'))).toBe(true);
        expect(self().inventory.has(gameId('rs:thieving_hood'))).toBe(true);
    });

    it('has Emerald bank for anyone, by talk or at once', async () => {
        train(1, 1);
        const bank = (widgets.bank as { screenWidget: { widgetId: number } }).screenWidget.widgetId;
        const said = await use(emerald, 'Talk-to', ['Yes actually, can you help?']);
        expect(said).toContain("Got anything you don't want to lose?");
        expect(await screen()).toBe(bank);
        await use(emerald, 'Bank');
        expect(await screen()).toBe(bank);
    });

    it('has Brian stop whoever tries the maze', async () => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        await player.walkTo(3056, 4988);
        await time.advance(14);
        await player.click('object:7256@3056,4991', 'Open');
        expect(await talkThrough(player, time, [])).toContain('Come and talk to me before you go wandering around in there.');
    });
});
