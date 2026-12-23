import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** Two players and their friends lists, private messages and names, by the client's own buttons and boxes. */
describe('friends', () => {
    const FRIENDS_TAB = 8;
    const IGNORE_TAB = 9;
    const ADD_BUTTON = { x: 605, y: 434 };
    const FIRST_ROW = { x: 590, y: 240 };
    /** The middle of "Private chat" under the chatbox: a click goes from on to friends to off. */
    const PRIVATE_CHAT = { x: 180, y: 470 };
    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;

    const start = async (seed: number): Promise<void> => {
        scene = await Scene.create({ seed });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        scene.placeSecondPlayer({ at: { x: 3223, y: 3218 } });
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;
        await time.advance(3);
        await player.openTab(FRIENDS_TAB);
        await second.openTab(FRIENDS_TAB);
        await time.advance(1);
    };
    const press = async (who: PlayerChannel, { x, y }: { x: number; y: number }): Promise<void> => {
        await who.menuAt(x, y);
        await who.press(x, y);
        await time.advance(2);
    };
    const type = async (who: PlayerChannel, text: string): Promise<void> => {
        await who.say(text);
        await time.advance(3);
    };
    const add = async (who: PlayerChannel, name: string): Promise<void> => {
        await press(who, ADD_BUTTON);
        await type(who, name);
    };
    /** Takes the first name off the open list, by its own menu. */
    const remove = async (who: PlayerChannel): Promise<void> => {
        await who.menuAt(FIRST_ROW.x, FIRST_ROW.y);
        await who.menuPick(FIRST_ROW.x, FIRST_ROW.y, 'Remove');
        await time.advance(2);
    };
    const message = async (who: PlayerChannel, text: string): Promise<void> => {
        await press(who, FIRST_ROW);
        await type(who, text);
    };
    /** What the side tab shows of the first name on it. */
    const listed = async (who: PlayerChannel): Promise<string> =>
        ((await who.interfaces()).widgets.tabArea ?? [])
            .filter(widget => widget.visible && widget.text)
            .slice(0, 2)
            .map(widget => widget.text)
            .join(' ');
    /** Every word on the side tab. */
    const tabNames = async (who: PlayerChannel): Promise<(string | null | undefined)[]> =>
        ((await who.interfaces()).widgets.tabArea ?? []).filter(({ visible }) => visible).map(({ text }) => text);
    const chat = async (who: PlayerChannel): Promise<string[]> =>
        (await who.look(0)).chat.map(line => `${line.type} ${line.name} ${line.text}`);

    afterEach(async () => {
        await scene.destroy();
    });

    it('one added is online at once, and both see what is written to them', async () => {
        await start(116);
        await add(player, 'harness2');
        expect(await listed(player)).toBe('Harness2 World1');
        await message(player, 'hello friend');
        // Types 3 and 6: "From Harness:" and "To Harness2:"
        expect(await chat(second)).toContain('3 Harness Hello friend');
        expect(await chat(player)).toContain('6 Harness2 Hello friend');
    }, 240_000);

    it('private chat on friends hides one who has not added the other back, and ignoring hides', async () => {
        await start(117);
        await add(player, 'harness2');
        await press(second, PRIVATE_CHAT);
        expect(await listed(player)).toBe('Harness2 Offline');
        await add(second, 'harness');
        expect(await listed(player)).toBe('Harness2 World1');
        await press(second, PRIVATE_CHAT);
        expect(await listed(player)).toBe('Harness2 Offline');
        await press(second, PRIVATE_CHAT);
        expect(await listed(player)).toBe('Harness2 World1');
        // A friend must be taken off before they can be ignored
        await remove(second);
        await second.openTab(IGNORE_TAB);
        await time.advance(1);
        await add(second, 'harness');
        expect(scene.world.findPlayer(scene.secondUsername)!.social.ignored).toEqual(['harness']);
        expect(await listed(player)).toBe('Harness2 Offline');
        await remove(second);
        expect(await listed(player)).toBe('Harness2 World1');
    }, 240_000);

    it('one whose client dies is offline at once', async () => {
        await start(118);
        await add(player, 'harness2');
        scene.loseSecondClient(time, 'killed');
        for (let tick = 0; tick < 5 && scene.world.findPlayer(scene.secondUsername); tick++) {
            await time.advance(1);
        }
        await time.advance(2);
        expect(await listed(player)).toBe('Harness2 Offline');
        expect(await chat(player)).toContain('5  Harness2 has logged out.');
    }, 240_000);

    it('one whose connection falls silent is offline within a hundred ticks', async () => {
        await start(119);
        await add(player, 'harness2');
        scene.loseSecondClient(time, 'frozen');
        await time.advance(90);
        expect(await listed(player)).toBe('Harness2 World1');
        await time.advance(15);
        expect(scene.world.findPlayer(scene.secondUsername)).toBeNull();
        expect(await listed(player)).toBe('Harness2 Offline');
    }, 240_000);

    it('one who asks to trade is named as the client names them', async () => {
        await start(120);
        const other = (await second.look(5)).entities.find(({ type, name }) => type === 'player' && name === 'Harness')!;
        await second.click(other.ref, 'Trade with');
        await time.advance(4);
        expect(await chat(player)).toContain('4 Harness2 wishes to trade with you.');
    }, 240_000);

    it('one ignored stays ignored over logins, until taken off the list', async () => {
        await start(121);
        await player.openTab(IGNORE_TAB);
        await time.advance(1);
        await add(player, 'harness2');
        const heard = async (text: string): Promise<boolean> => {
            await type(second, text);
            return (await chat(player)).some(line => line.endsWith(text));
        };
        expect(await heard('First words')).toBe(false);
        for (const words of ['Second words', 'Third words']) {
            await scene.relog(time);
            await player.openTab(IGNORE_TAB);
            await time.advance(1);
            expect(await tabNames(player)).toContain('Harness2');
            expect(await heard(words)).toBe(false);
        }
        await remove(player);
        expect(await tabNames(player)).not.toContain('Harness2');
        expect(scene.world.findPlayer(scene.username)!.social.ignored).toEqual([]);
        expect(await heard('Fourth words')).toBe(true);
        await scene.relog(time);
        await player.openTab(IGNORE_TAB);
        await time.advance(1);
        expect(await tabNames(player)).not.toContain('Harness2');
    }, 240_000);
});
