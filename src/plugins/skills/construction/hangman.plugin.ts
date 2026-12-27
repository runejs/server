import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';
import { FORMS, Hangman, MOST_LETTERS, WORDS } from './hangman';
import { type Home, homeOf } from './home';
import { endGame, offerPrize } from './prizes';
import { piecesOf } from './rooms';
import { Turns } from './turns';
import { watchHouses } from './visits';

/**
 * Hangman in the games room, for everybody in the house: the figure stands in the machine's place while it is played (3944 to 3953, "Guess-letter" and
 * "Banish"; the hanged one has "Reset"), and its window (393) is in the chatbox, a guess at a time. The words, the turns, the sounds and the tick between a
 * guess and its answer are recorded (OSRS, rsprox 2747 to 2751); "Hangman word:" is on a film of 2006-07 too (SlF81mtidlA, 1:45).
 *
 * UNVERIFIED (MF-156): that a sixth letter put to others, or one twice, sounds as a wrong word; that a turn waits only for others who have guessed in the same game, and all of a game that is lost, which nobody has recorded: that
 * the word is told as he hangs. A film or a recording would settle both.
 */
const MACHINE = piecesOf('games_room', 'game').find(({ key }) => key === 'hangman')!.objects;
const FIGURES = Array.from({ length: FORMS }, (_, form) => (form === 0 ? 'rs:hangman_game' : `rs:hangman_game:${3944 + form}`));

const BOARD = 393;
const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const Child = { GUESS: 27, GUESSED: 28, WORD: 29, HOW: 31 } as const;
/** poh_select and poh_wrong: a letter guessed is heard by who guesses it, one put to others and a word guessed wrongly by all about them. */
const Sound = { SELECT: 970, WRONG: 990 };
const HEARD = 5;

interface Played {
    game: Hangman;
    figure: Npc;
    machine: LandscapeObject;
    turns: Turns;
    /** A guess has been made and its answer is still to come. */
    answering?: boolean;
}
const played = new WeakMap<Home, Played>();
/** The letters somebody is putting together, to guess them at once. */
const together = new WeakMap<Player, string[]>();

const tellAll = ({ instance }: Home, line: string): void => instance.players.forEach(player => player.sendMessage(line));

/** The word as it is known, from the figure and in every chatbox. */
const tellWord = (home: Home, { game, figure }: Played): void => {
    figure.say(game.shown);
    tellAll(home, `Hangman word: ${game.shown}`);
};

const packAway = (home: Home): void => {
    const now = played.get(home);
    if (now) {
        played.delete(home);
        now.figure.despawn();
        endGame(home, 'hangman');
    }
};
const putBack = (home: Home): void => {
    const machine = played.get(home)?.machine;
    packAway(home);
    const room = machine && home.roomOf(machine);
    const spot = machine && home.spotAt(machine);
    if (room && spot) {
        home.showSpot(room, spot);
    }
};
watchHouses({
    anew: owner => {
        const home = homeOf(owner);
        if (home) {
            packAway(home);
        }
    },
    ownerOut: packAway,
});

const aWord = (): Hangman => new Hangman(WORDS[randomBetween(0, WORDS.length - 1)]);

const activate: objectInteractionActionHandler = async ({ player, object }) => {
    const home = homeOf(player);
    if (!home || played.has(home)) {
        return;
    }
    if (home.building) {
        player.sendMessage('You cannot start a game while in building mode.');
        return;
    }
    await offerPrize(player, home, 'hangman');
    if (homeOf(player) !== home || home.building || played.has(home)) {
        return;
    }
    const at = new Position(object.x, object.y, object.level);
    const figure = await activeWorld.spawnNpc(FIGURES[0], at, 'SOUTH', 0, home.instance, { respawn: false });
    if (played.has(home)) {
        // Somebody else was as quick
        figure.despawn();
        return;
    }
    home.instance.despawnGameObject(object);
    const now: Played = { game: aWord(), figure, machine: object, turns: new Turns() };
    played.set(home, now);
    tellWord(home, now);
    player.sendMessage('You activate the hangman game.');
};

const showBoard = (player: Player, { shown }: Hangman): void => {
    const { outgoingPackets, interfaceState } = player;
    together.delete(player);
    outgoingPackets.updateWidgetString(BOARD, Child.WORD, shown);
    outgoingPackets.updateWidgetString(BOARD, Child.GUESSED, '');
    outgoingPackets.toggleWidgetVisibility(BOARD, Child.HOW, true);
    interfaceState.openWidget(BOARD, { slot: 'chatbox' });
};

const look: npcInteractionActionHandler = ({ player }) => {
    const now = played.get(homeOf(player)!);
    if (now) {
        showBoard(player, now.game);
    }
};

/** Off the client too, with whatever letters were being put together on it. */
const closeBoard = (player: Player): void => {
    together.delete(player);
    if (player.interfaceState.widgetOpen('chatbox', BOARD)) {
        player.interfaceState.closeAllSlots();
    }
};

/** Guesses one letter, or with several the whole word. */
const guess = async (player: Player, home: Home, now: Played, letters: string | string[]): Promise<void> => {
    const { game, turns, figure } = now;
    closeBoard(player);
    if (now.answering || !turns.mayGo(player)) {
        return;
    }
    turns.goes(player);
    const isWrongWord = typeof letters !== 'string' && !game.solve(letters);
    if (typeof letters === 'string' && !game.guess(letters)) {
        figure.changeType(FIGURES[game.form]);
    }
    if (isWrongWord) {
        heard(player, Sound.WRONG);
    } else if (!game.won) {
        // The word itself has its jingle alone
        player.playSound(Sound.SELECT);
    }
    now.answering = true;
    await schedule(1);
    now.answering = false;
    if (played.get(home) !== now) {
        return;
    }
    if (game.won) {
        tellAll(home, `Hangman word: ${game.word}! ${player.displayName} is the winner!`);
        player.music.jingle('rs:game_win');
        endGame(home, 'hangman', player);
        putBack(home);
    } else if (game.lost) {
        tellAll(home, `Hangman word: ${game.word}!`);
        endGame(home, 'hangman');
    } else if (isWrongWord) {
        figure.say(`${player.displayName} guessed wrongly.`);
    } else {
        tellWord(home, now);
    }
};

const heard = ({ position, instance }: Player, sound: number): void =>
    activeWorld.playLocationSound(position, instance.instanceId, sound, 1, HEARD);

const click: buttonActionHandler = async ({ player, buttonId }) => {
    const home = homeOf(player);
    const now = home && played.get(home);
    if (!now || now.game.won || now.game.lost) {
        closeBoard(player);
        return;
    }
    const picked = together.get(player);
    if (buttonId === Child.GUESS) {
        if (!picked) {
            together.set(player, []);
            player.outgoingPackets.toggleWidgetVisibility(BOARD, Child.HOW, false);
        } else {
            await guess(player, home, now, picked);
        }
        return;
    }
    const letter = ALPHABET[buttonId];
    if (!picked) {
        if (!now.game.knows(letter)) {
            await guess(player, home, now, letter);
        }
    } else if (now.game.knows(letter) || picked.includes(letter) || picked.length === MOST_LETTERS) {
        heard(player, Sound.WRONG);
    } else {
        picked.push(letter);
        player.outgoingPackets.updateWidgetString(BOARD, Child.GUESSED, picked.join(''));
        heard(player, Sound.SELECT);
    }
};

const reset: npcInteractionActionHandler = async ({ player }) => {
    const home = homeOf(player);
    const now = home && played.get(home);
    if (!home || !now?.game.lost) {
        return;
    }
    await offerPrize(player, home, 'hangman');
    if (played.get(home) !== now || !now.game.lost) {
        return;
    }
    now.game = aWord();
    now.turns = new Turns();
    now.figure.changeType(FIGURES[0]);
    tellWord(home, now);
};

const banish: npcInteractionActionHandler = ({ player }) => {
    const home = homeOf(player);
    if (home) {
        putBack(home);
    }
};

export default {
    pluginId: 'rs:house_hangman',
    hooks: [
        { type: 'object_interaction', objectIds: MACHINE, options: 'activate', walkTo: true, handler: activate },
        { type: 'npc_interaction', npcs: FIGURES, options: 'guess-letter', walkTo: true, handler: look },
        { type: 'npc_interaction', npcs: FIGURES, options: 'reset', walkTo: true, handler: reset },
        { type: 'npc_interaction', npcs: FIGURES, options: 'banish', walkTo: true, handler: banish },
        { type: 'button', widgetId: BOARD, buttonIds: [...ALPHABET.keys(), Child.GUESS], handler: click },
    ],
} satisfies ContentPlugin;
