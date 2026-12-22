import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Thessalia's shop and her makeover, as her customers have them. */
describe('Thessalia', () => {
    const MANS_TOPS = 207;
    const WOMANS_LEGWEAR = 201;
    const CONFIRM = 106;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let thessalia: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const coins = () => self().inventory.amount(gameId('rs:coins'));
    const chat = async () => (await player.look(1)).chat.map(({ text }) => text);
    const screen = async () => (await player.look(0)).interfaces.screen;

    const click = async (option: string): Promise<void> => {
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === thessalia.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
    };
    const openCatalogue = async (choice: string, widget: number): Promise<void> => {
        await click('Talk-to');
        await talkThrough(player, time, ['What have you got?', 'Tell me more about this makeover.', choice]);
        for (let tick = 0; tick < 5 && (await screen()) !== widget; tick++) {
            await time.advance(1);
        }
        expect(await screen()).toBe(widget);
    };
    const press = async (widget: number, child: number): Promise<void> => {
        await player.click(`widget:${(widget << 16) | child}`);
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 119 });
        thessalia = await scene.spawnNpc('rs:thessalia', { x: 3224, y: 3219 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, inventory: [{ itemId: gameId('rs:coins'), amount: 1200 }] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens one shop to a trade', async () => {
        const opened = jest.spyOn(self().interfaceState, 'openWidget');
        await click('Trade');
        for (let tick = 0; tick < 8 && (await screen()) === null; tick++) {
            await time.advance(1);
        }
        await time.advance(2);
        expect(opened.mock.calls.filter(([, { slot }]) => slot === 'screen')).toHaveLength(1);
        opened.mockRestore();
        self().interfaceState.closeAllSlots();
        await time.advance(1);
    });

    it('takes nothing when the catalogue is closed', async () => {
        const before = { ...self().appearance };
        await openCatalogue("I'd like to change my top please.", MANS_TOPS);
        await press(MANS_TOPS, 159);
        await press(MANS_TOPS, 165);
        await press(MANS_TOPS, 92);
        self().interfaceState.closeAllSlots();
        await time.advance(2);
        expect(self().appearance).toEqual(before);
        expect(coins()).toBe(1200);
    });

    it('changes his top for 500 coins once style, arms and colour are picked, and all see it', async () => {
        await openCatalogue("I'd like to change my top please.", MANS_TOPS);
        // The jacket, musclebound: no colour yet
        await press(MANS_TOPS, 159);
        await press(MANS_TOPS, 165);
        await press(MANS_TOPS, CONFIRM);
        expect(await chat()).toContain('You must make a selection from all three categories.');
        // Crimson
        await press(MANS_TOPS, 92);
        expect([(await player.varp(261)).value, (await player.varp(262)).value, (await player.varp(263)).value]).toEqual([3, 2, 3]);
        const redrawn = jest.spyOn(self().updateFlags, 'appearanceUpdateRequired', 'set');
        await press(MANS_TOPS, CONFIRM);
        expect(redrawn).toHaveBeenCalledWith(true);
        redrawn.mockRestore();
        expect(await talkThrough(player, time)).toContain('Thanks!');
        expect(self().appearance).toMatchObject({ torso: 21, arms: 27, torsoColor: 2 });
        expect(coins()).toBe(700);
    });

    it('keeps it for them when they log out', async () => {
        await scene.relog(time);
        expect(self().appearance).toMatchObject({ torso: 21, arms: 27, torsoColor: 2 });
    });

    it('changes her legwear: the long narrow skirt, in emerald', async () => {
        self().appearance = { ...self().appearance, gender: 1 };
        await openCatalogue("I'd like to change my legwear please.", WOMANS_LEGWEAR);
        await press(WOMANS_LEGWEAR, 134);
        // The legwear's colours begin with emerald, though its button is the last
        await press(WOMANS_LEGWEAR, 105);
        await press(WOMANS_LEGWEAR, CONFIRM);
        await talkThrough(player, time);
        expect(self().appearance).toMatchObject({ legs: 74, legColor: 0 });
        expect(coins()).toBe(200);
    });

    it('turns away one who cannot pay', async () => {
        await openCatalogue("I'd like to change my legwear please.", WOMANS_LEGWEAR);
        await press(WOMANS_LEGWEAR, 131);
        await press(WOMANS_LEGWEAR, 90);
        await press(WOMANS_LEGWEAR, CONFIRM);
        expect(await chat()).toContain('You do not have enough money.');
        expect(self().appearance).toMatchObject({ legs: 74, legColor: 0 });
        expect(coins()).toBe(200);
    });
});
