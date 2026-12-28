import { widgets } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/** Falador's east bank, whose booths are another object (11758) than Varrock's and Al Kharid's; and three whose banker is not the common one. */
describe('bank booths', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 106, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3012, y: 3356 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const uses = async (option: 'Use' | 'Use-quickly') => {
        const booth = (await player.look(12)).entities.find(({ name, options }) => name === 'Bank booth' && options?.includes(option))!;
        await clickInView(player, time, booth.ref, option);
    };
    const bankIsOpen = async (): Promise<boolean> => (await player.interfaces()).interfaces.screen === widgets.bank.screenWidget.widgetId;
    const shuts = async () => {
        self().interfaceState.closeAllSlots();
        await time.advance(2);
    };

    it('open the bank', async () => {
        await uses('Use-quickly');
        await time.advance(10);
        expect(await bankIsOpen()).toBe(true);
        await shuts();
    });

    it('have the banker behind them speak when one is just used, who opens it too', async () => {
        await uses('Use');
        const said = await talkThrough(player, time, ["I'd like to access my bank account, please."]);
        expect(said).toContain('Good day, how may I help you?');
        await time.advance(2);
        expect(await bankIsOpen()).toBe(true);
        await shuts();
    });

    it.each([
        ["Canifis', a level up in the map", [3511, 3480], 'Good day, how may I help you?'],
        ["Port Phasmatys', whose ghost nobody understands", [3688, 3467], 'Woooo wooo wooooo woooo'],
        ["the Warriors' Guild's", [2844, 3543], 'Greetings warrior, how may I help you?'],
    ] as const)('have their own banker speak: %s', async (_, [x, y], words) => {
        self().teleport(new Position(x, y, 0));
        await time.advance(5);
        await uses('Use');
        const talk = new Conversation(player, time);
        await talk.until(words);
        expect(await bankIsOpen()).toBe(false);
        await shuts();
        self().teleport(new Position(3012, 3356, 0));
        await time.advance(5);
    });

    it('open the bank at once with no banker by', async () => {
        scene.world.findNpcsByKey('rs:banker').forEach(banker => scene.world.deregisterNpc(banker));
        await time.advance(1);
        await uses('Use');
        await time.advance(10);
        expect(await bankIsOpen()).toBe(true);
    });
});
