import { gameId } from '@engine/config/item-keys';
import { FORMS, WORDS } from '@plugins/skills/construction/hangman';
import { homeOf } from '@plugins/skills/construction/home';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import { visit } from '@plugins/skills/construction/visits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';
import { clickInView } from './util/click-in-view';

/** Two players in a house's games room, each with a client: coins in the prize chest, and a game of hangman for them. */
describe("a house's games room", () => {
    const ROOM = { x: 0, y: 1 };
    const [HOST, GUEST] = ['harness', 'harness2'];
    const COINS = 'rs:coins';
    const KEY = 'rs:prize_key';
    const Id = { chest: 13385, machine: 13404, board: 393, guess: 27 };
    const FIGURE = 'Hangman game';

    let scene: Scene;
    let player: PlayerChannel;
    let friend: PlayerChannel;
    let time: Lockstep;
    let host: AtHome;
    let guest: AtHome;

    const prize = (): number | undefined => (host.self.savedMetadata.house as OwnedHouse).prize;
    const channelOf = (who: AtHome): PlayerChannel => (who === host ? player : friend);

    const figure = async (who: AtHome) =>
        (await channelOf(who).look(15)).entities.find(({ type, name }) => type === 'npc' && name === FIGURE);
    /** The word as the chat has it last. */
    const word = async (who: AtHome): Promise<string> => {
        const line = (await who.chat()).filter(text => text.startsWith('Hangman word: ')).at(-1);
        return line?.slice('Hangman word: '.length).split('!')[0] ?? '';
    };
    const openBoard = async (who: AtHome): Promise<void> => {
        await clickInView(channelOf(who), time, (await figure(who))!.ref, 'Guess-letter');
        await who.until(async () => (await channelOf(who).look(0)).interfaces.chatbox === Id.board);
    };
    const press = async (who: AtHome, letter: string): Promise<void> => {
        await who.press(Id.board, letter.charCodeAt(0) - 'A'.charCodeAt(0));
        // The answer to a guess comes a tick after it
        await time.advance(1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2565 });
        const skills = { attack: 80, strength: 80 };
        scene.placePlayer({ at: { x: 2953, y: 3224 }, skills });
        scene.placeSecondPlayer({ at: { x: 2954, y: 3224 }, skills });
        const begun = await scene.begin();
        player = begun.player;
        friend = begun.second!;
        time = begun.time;
        host = new AtHome(scene, player, time);
        guest = new AtHome(scene, friend, time, GUEST);
        await host.settle([{ kind: 'games_room', ...ROOM, turn: 0, pieces: { game: 'hangman', storage: 'oak_prize_chest' } }]);
        void visit(guest.self, homeOf(host.self)!, () => true);
        await time.advance(4);
        await host.standIn(ROOM, { x: 4, y: 4 });
        await guest.standIn(ROOM, { x: 3, y: 4 });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('adds coins to the chest for anybody, five hundred at most, and says how it stands to one without a key', async () => {
        const said = async (): Promise<string> => {
            const { widgets } = await friend.interfaces();
            return [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].map(({ text }) => text).join(' ');
        };
        const adds = async (amount: number): Promise<void> => {
            await guest.use(Id.chest, 'Open');
            await guest.until(async () => (await said()).includes('Prize amount:'));
            expect(await said()).toContain('No game is currently being played');
            await guest.choose('Click here to continue');
            await guest.choose('Yes');
            await friend.say(`${amount}`);
            await time.advance(2);
        };
        guest.self.giveItem({ itemId: gameId(COINS), amount: 800 });
        await adds(501);
        expect(await said()).toContain('That chest can only store 500 coins.');
        expect(prize()).toBeUndefined();
        await guest.choose('Click here to continue');
        await adds(500);
        expect(await said()).toContain('You add 500 coins.');
        expect([prize(), guest.held(COINS)]).toEqual([500, 300]);
        await guest.choose('Click here to continue');
        await time.advance(5);
        expect(await guest.see(Id.chest)).toHaveLength(1);
    });

    it('is asked whether the prize is for the game, and puts the figure in the place of the machine', async () => {
        await host.use(Id.machine, 'Activate');
        await host.choose('Yes');
        await time.advance(2);
        expect(await host.chat()).toContain('You activate the hangman game.');
        expect(await word(guest)).toMatch(/^_{5,10}$/);
        expect(await figure(guest)).toBeDefined();
        expect(await host.see(Id.machine)).toHaveLength(0);
    });

    it('is played in turns, a letter each, until somebody has the word, and the key and the coins with it', async () => {
        const wrong = new Set<string>();
        let turn = host;
        for (let guesses = 0; guesses < 26 && (await word(host)).includes('_'); guesses++) {
            const shown = await word(host);
            const fits = WORDS.filter(
                each =>
                    each.length === shown.length &&
                    [...each].every((letter, at) => (shown[at] === '_' ? !shown.includes(letter) : shown[at] === letter)),
            ).filter(each => ![...wrong].some(letter => each.includes(letter)));
            const letters = [...new Set(fits.join(''))].filter(letter => !shown.includes(letter));
            const best = letters.sort(
                (one, other) => fits.filter(each => each.includes(other)).length - fits.filter(each => each.includes(one)).length,
            )[0];
            await openBoard(turn);
            const jingles = jest.spyOn(turn.self.music, 'jingle');
            const heard = (await turn.hears(() => press(turn, best))).map(({ id }) => id);
            const now = await word(host);
            // The board is off the client as well
            expect((await channelOf(turn).look(0)).interfaces.chatbox).not.toBe(Id.board);
            // poh_select for every guess but the one that has the word, which has its jingle alone
            expect(heard.filter(id => id === 970)).toHaveLength(now.includes('_') ? 1 : 0);
            // And that the client is told of it
            expect(jingles.mock.results.map(({ value }) => value)).toEqual(now.includes('_') ? [] : [true]);
            jingles.mockRestore();
            if (now === shown) {
                wrong.add(best);
            }
            if (guesses === 1 && (await word(host)).includes('_')) {
                // The same one again: not before the other
                await openBoard(turn);
                await press(turn, 'Q');
                expect(await turn.chat()).toContain("You've just had your turn.");
            }
            turn = turn === host ? guest : host;
        }
        expect(wrong.size).toBeLessThan(FORMS - 1);
        const winner = turn === host ? guest : host;
        const name = winner.self.displayName;
        expect(WORDS).toContain(await word(host));
        expect((await guest.chat()).some(line => line.endsWith(`! ${name} is the winner!`))).toBe(true);
        expect(winner.held(KEY)).toBe(1);
        await time.advance(2);
        expect(await figure(host)).toBeUndefined();
        expect(await host.see(Id.machine)).toHaveLength(1);
        const before = winner.held(COINS);
        await winner.use(Id.chest, 'Open');
        await winner.until(() => winner.held(KEY) === 0);
        expect([winner.held(COINS) - before, winner.held(KEY), prize()]).toEqual([500, 0, undefined]);
    });

    it('takes up to five letters at once for the whole word, which spares the figure, hangs it in the end, and sets it up anew', async () => {
        await host.use(Id.machine, 'Activate');
        await time.advance(6);
        await openBoard(host);
        await host.press(Id.board, Id.guess);
        const said: string[] = [];
        const guessing = (await figure(host))!;
        const npc = scene.world.npcList.find(each => each?.exists && each.worldIndex === guessing.index)!;
        const { say } = npc;
        npc.say = (line: string) => {
            said.push(line);
            say.call(npc, line);
        };
        const heard = await guest.hears(async () => {
            for (const letter of 'QQXJZVK') {
                await press(host, letter);
            }
        });
        // poh_select and poh_wrong, for all about: a letter twice is no use, and a sixth is one too many
        expect(heard.map(({ id }) => id)).toEqual([970, 990, 970, 970, 970, 970, 990]);
        // A word guessed wrongly: poh_wrong again, for all about, and a tick later the figure says whose it was; it is not built up, and the word is not told anew
        const [form, told] = [(await figure(host))!.id, (await host.chat()).filter(line => line.startsWith('Hangman word')).length];
        const overheads: string[] = [];
        const wrongly = await guest.hears(async () => {
            await host.press(Id.board, Id.guess);
            overheads.push(
                ...(await time.advance(1)).observations.filter(({ type }) => type === 'npc.chat').map(({ text }) => String(text)),
            );
        });
        expect(wrongly.map(({ id }) => id)).toEqual([990]);
        expect(said.concat(overheads)).toContain(`${host.self.displayName} guessed wrongly.`);
        expect((await figure(host))!.id).toBe(form);
        expect((await host.chat()).filter(line => line.startsWith('Hangman word'))).toHaveLength(told);
        expect((await player.look(0)).interfaces.chatbox).not.toBe(Id.board);
        for (let wrong = 1; wrong < FORMS; wrong++) {
            await openBoard(host);
            await press(host, 'Q');
        }
        expect(await word(host)).not.toContain('_');
        await time.advance(1);
        await clickInView(player, time, (await figure(host))!.ref, 'Reset');
        await host.until(async () => (await word(host)).includes('_'));
        await clickInView(player, time, (await figure(host))!.ref, 'Banish');
        await host.until(async () => (await figure(host)) === undefined);
        expect(await host.see(Id.machine)).toHaveLength(1);
    });

    it('has a stone struck in turns too, with a sound of its own for a blow out of turn', async () => {
        await host.settle([{ kind: 'games_room', ...ROOM, turn: 0, pieces: { stone: 'clay_attack_stone' } }]);
        void visit(guest.self, homeOf(host.self)!, () => true);
        await time.advance(4);
        await host.standIn(ROOM, { x: 3, y: 4 });
        await guest.standIn(ROOM, { x: 4, y: 5 });
        await host.use(13393, 'Set-up');
        await host.until(async () => (await host.chat()).includes('You activate the stone.'), 8);
        const hit = async (who: AtHome): Promise<void> => {
            const stone = (await channelOf(who).look(15)).entities.find(({ type, name }) => type === 'npc' && name === 'Combat stone')!;
            await clickInView(channelOf(who), time, stone.ref, 'Hit');
            await time.advance(6);
        };
        await hit(host);
        await hit(guest);
        expect((await guest.hears(() => hit(guest))).filter(({ id }) => id === 990)).toHaveLength(1);
        expect(await guest.chat()).toContain("You've just had your turn.");
        // Till it shatters: the other reads whose blow it was
        const shattered = async (who: AtHome): Promise<boolean> => (await who.chat()).includes('You shatter the stone!');
        let [striker, other] = [host, guest];
        for (let blows = 0; blows < 60; blows++) {
            await hit(striker);
            if (await shattered(striker)) {
                break;
            }
            [striker, other] = [other, striker];
        }
        expect(await shattered(striker)).toBe(true);
        expect(await other.chat()).toContain(`${striker.self.displayName} has shattered the stone!`);
        expect(await shattered(other)).toBe(false);
    });

    it('has ten hoops for each of them, thrown from where they stand, and a board of who scores what', async () => {
        await host.settle([{ kind: 'games_room', ...ROOM, turn: 0, pieces: { ranging_game: 'hoop_and_stick' } }]);
        void visit(guest.self, homeOf(host.self)!, () => true);
        await time.advance(4);
        await host.standIn(ROOM, { x: 3, y: 4 });
        await guest.standIn(ROOM, { x: 4, y: 5 });
        const before = [host, guest].map(({ self }) => self.skills.ranged.exp);
        const STICK = 13398;
        const board = async (who: AtHome): Promise<Map<number, string>> =>
            new Map(((await channelOf(who).interfaces()).widgets.walkable ?? []).map(({ id, text }) => [id & 0xffff, text ?? '']));
        const stood = [host, guest].map(({ self }) => self.position.copy());
        // By turns: the game is over once everybody who has begun has had their ten
        for (let shot = 1; shot <= 10; shot++) {
            for (const who of [host, guest]) {
                // Not while the last hoop is on it: it turns back into the bare one under the mouse
                await host.until(() => host.standing(STICK) === 1);
                await who.until(async () => (await who.see(STICK)).length === 1);
                await who.use(STICK, 'Hoop');
                const row = who === host ? 0 : 1;
                await who.until(async () => (await board(who)).get(10 + row) === `${shot}`, 8);
            }
        }
        expect([host, guest].map(({ self }, at) => self.position.equals(stood[at]))).toEqual([true, true]);
        const seen = await board(host);
        const scores = [14, 15].map(child => Number(seen.get(child)));
        const gained = [host, guest].map(({ self }, at) => self.skills.ranged.exp - before[at]);
        expect(gained).toEqual(scores.map(score => score * 2.5));
        const best = Math.max(...scores);
        expect([18, 19].map(child => seen.get(child))).toEqual(scores.map(score => (score === best ? 'Winner!' : '')));
        await time.advance(22);
        expect((await player.look(0)).interfaces.walkable).toBeNull();
    });
});
