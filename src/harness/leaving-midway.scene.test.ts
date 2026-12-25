import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter, LUMBRIDGE, VARROCK, teleportRunes } from './util/cut-short';

/**
 * A player who shuts the window, or logs out, in the middle of what they have paid for: it comes to its end before they go, as Lost
 * City 377's engine has it, and they come back where it took them.
 */
describe('A player who leaves midway', () => {
    const PORT_SARIM = { x: 3029, y: 3219 };
    const KARAMJA = { x: 2956, y: 3143, level: 1 };
    const BY_TRADER_STAN = { x: 3040, y: 3193 };
    const CATHERBY = { x: 2792, y: 3417, level: 1 };
    const LORRIS = 377;
    const [MAGIC_TAB, LOGOUT_TAB] = [6, 10];
    const VARROCK_TELEPORT = 'widget:' + ((192 << 16) | 12);
    const LOGOUT_BUTTON = 'widget:' + ((182 << 16) | 6);
    const COINS = 5000;

    let scene: Scene;
    let time: Lockstep;
    let fighter: Fighter;

    const coins = () => fighter.player.inventory.amount(gameId('rs:coins'));
    const laws = () => fighter.player.inventory.amount(gameId('rs:law_rune'));
    const goesTo = async ({ x, y }: { x: number; y: number }) => {
        fighter.player.teleport(new Position(x, y, 0));
        await time.advance(3);
    };
    const casts = async () => {
        await goesTo(LUMBRIDGE);
        await fighter.channel.openTab(MAGIC_TAB);
        await time.advance(1);
        const before = laws();
        await fighter.channel.click(VARROCK_TELEPORT);
        await time.advance(1);
        expect(laws()).toBe(before - 1);
        expect(fighter.stands()).toMatchObject(LUMBRIDGE);
    };
    const isInVarrock = () => {
        const { x, y } = fighter.stands();
        return Math.abs(x - VARROCK.x) + Math.abs(y - VARROCK.y) < 8;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 647, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: LUMBRIDGE });
        scene.placeSecondPlayer({
            at: PORT_SARIM,
            skills: { magic: 50 },
            inventory: [{ itemId: gameId('rs:coins'), amount: COINS }, ...teleportRunes()],
        });
        const begun = await scene.begin();
        ({ time } = begun);
        fighter = new Fighter(scene, time, begun.second!);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    // Each test stands by itself, whatever became of the one before
    beforeEach(async () => {
        if (!fighter.online) {
            await fighter.comesBack();
        }
        await time.advance(8);
    });

    it('gets where the ship they paid for sails, the window shut at sea', async () => {
        await fighter.clicks('Pay-fare', seen => seen.type === 'npc' && seen.id === LORRIS);
        await fighter.talksUntil(() => coins() === COINS - 30, ['Yes please.']);
        expect(fighter.stands()).toMatchObject({ level: 0 });
        await fighter.shutsTheWindow();
        expect(await fighter.untilGone()).toBeLessThan(20);
        await fighter.comesBack();
        expect(fighter.stands()).toMatchObject({ ...KARAMJA, held: false });
        expect(coins()).toBe(COINS - 30);
    }, 300_000);

    it('gets where the charter ship sails, the window shut as the fare is taken', async () => {
        await goesTo(BY_TRADER_STAN);
        await fighter.clicks('Charter', seen => seen.type === 'npc' && seen.name === 'Trader Stan');
        const onTheMap = async () =>
            ((await fighter.channel.interfaces()).widgets.screen ?? []).find(each => each.visible && each.text === 'Catherby');
        for (let tick = 0; tick < 10 && !(await onTheMap()); tick++) {
            await time.advance(1);
        }
        const before = coins();
        await fighter.channel.click((await onTheMap())!.ref, 'Ok');
        await fighter.talksUntil(() => coins() < before, ['Okay']);
        await fighter.shutsTheWindow();
        await fighter.untilGone();
        await fighter.comesBack();
        expect(fighter.stands()).toMatchObject(CATHERBY);
    }, 300_000);

    it('gets where a teleport takes them, the window shut as the runes are gone', async () => {
        await casts();
        await fighter.shutsTheWindow();
        expect(await fighter.untilGone()).toBeGreaterThan(0);
        await fighter.comesBack();
        expect(isInVarrock()).toBe(true);
    }, 300_000);

    it('gets there too with a click on the logout button', async () => {
        await casts();
        await fighter.channel.openTab(LOGOUT_TAB);
        await time.advance(1);
        await fighter.channel.click(LOGOUT_BUTTON);
        for (let tick = 0; tick < 10 && fighter.online; tick++) {
            await time.advance(1);
        }
        expect(fighter.online).toBeNull();
        scene.loseSecondClient(time, 'killed');
        await fighter.comesBack();
        expect(isInVarrock()).toBe(true);
    }, 300_000);

    it('is let go at once by the logout button when nothing holds them', async () => {
        await fighter.channel.openTab(LOGOUT_TAB);
        await time.advance(1);
        await fighter.channel.click(LOGOUT_BUTTON);
        await time.advance(2);
        expect(fighter.online).toBeNull();
    }, 120_000);
});
