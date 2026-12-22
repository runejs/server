import { widgetScripts } from '@engine/world/config/widget';
import { logger } from '@runejs/common';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** What the client only shows once login has told it: the Report Abuse form, and the music tab on AUTO. */
describe('after logging in', () => {
    const REPORT_ABUSE_BUTTON = { x: 456, y: 470 };
    const PASSWORD_SCAMMING = 94;
    const FORM = 314;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 110 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('the music tab shows AUTO, as the server plays it', async () => {
        expect((await player.varp(widgetScripts.musicPlayerAutoManual)).value).toBe(1);
        expect((await player.varp(widgetScripts.musicPlayerLoop)).value).toBe(0);
    });

    it('Report Abuse opens its form, and what is sent goes to the log', async () => {
        const logged = jest.spyOn(logger, 'warn');
        await player.menuAt(REPORT_ABUSE_BUTTON.x, REPORT_ABUSE_BUTTON.y);
        await player.press(REPORT_ABUSE_BUTTON.x, REPORT_ABUSE_BUTTON.y);
        await time.advance(1);
        expect((await player.look(0)).interfaces.screen).toBe(FORM);
        await player.say('some scammer');
        await time.advance(1);
        await player.click(`widget:${(FORM << 16) | PASSWORD_SCAMMING}`);
        await time.advance(2);
        expect((await player.look(0)).interfaces.screen).toBeNull();
        expect(logged.mock.calls.map(([line]) => String(line))).toContain(
            'Abuse report: harness reports some_scammer for 3: Password scamming @ 3222,3218,0',
        );
        expect((await player.look(0)).chat.map(line => line.text)).toContain('Thank-you, your abuse report has been received');
        logged.mockRestore();
    });
});
