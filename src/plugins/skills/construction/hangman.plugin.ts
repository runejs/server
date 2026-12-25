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
import { watchHouses } from './visits';

/**
 * Hangman in the games room, for everybody in the house: the figure stands in the machine's place while it is played (3944 to 3953, "Guess-letter" and
 * "Banish"; the hanged one has "Reset"), and its window (393) is in the chatbox, a guess at a time. The words, the turns, the sounds and the tick between a
 * guess and its answer are recorded (OSRS, rsprox 2747 to 2751); "Hangman word:" is on a film of 2006-07 too (SlF81mtidlA, 1:45).
 *
 * UNVERIFIED (MF-156): that a turn waits only for others who have guessed in the same game, and all of a game that is lost, which nobody has recorded: that
 * the word is told as he hangs. A film or a recording would settle both.
 */
const MACHINE = piecesOf('games_room', 'game').find(({ key }) => key === 'hangman')!.objects;
const FIGURES = Array.from({ length: FORMS }, (_, form) => (form === 0 ? 'rs:hangman_game' : `rs:hangman_game:${3944 + form}`));

const BOARD = 393;
const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const Child = { GUESS: 27, GUESSED: 28, WORD: 29, HOW: 31 } as const;
/** poh_select, for the one who guesses */
const GUESSED = 970;

interface Played {
    game: Hangman;
    figure: Npc;
    machine: LandscapeObject;
    /** Who has guessed in it, the last of them last. */
    guessers: Player[];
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
    const now: Played = { game: aWord(), figure, machine: object, guessers: [] };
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

const guess = async (player: Player, home: Home, now: Played, letters: string[]): Promise<void> => {
    const { game, guessers, figure } = now;
    player.interfaceState.closeWidget('chatbox', BOARD);
    if (now.answering || (guessers.at(-1) === player && guessers.some(other => other !== player && homeOf(other) === home))) {
        player.sendMessage("You've just had your turn.");
        return;
    }
    guessers.push(player);
    player.playSound(GUESSED);
    if (!game.guess(letters)) {
        figure.changeType(FIGURES[game.form]);
    }
    now.answering = true;
    await schedule(1);
    now.answering = false;
    if (played.get(home) !== now) {
        return;
    }
    if (game.won) {
        tellAll(home, `Hangman word: ${game.word}! ${player.displayName} is the winner!`);
        player.music.jingle('game_win');
        endGame(home, 'hangman', player);
        putBack(home);
    } else if (game.lost) {
        tellAll(home, `Hangman word: ${game.word}!`);
        endGame(home, 'hangman');
    } else {
        tellWord(home, now);
    }
};

const click: buttonActionHandler = async ({ player, buttonId }) => {
    const home = homeOf(player);
    const now = home && played.get(home);
    if (!now || now.game.won || now.game.lost) {
        player.interfaceState.closeWidget('chatbox', BOARD);
        return;
    }
    const picked = together.get(player);
    if (buttonId === Child.GUESS) {
        if (!picked) {
            together.set(player, []);
            player.outgoingPackets.toggleWidgetVisibility(BOARD, Child.HOW, false);
        } else if (picked.length > 0) {
            await guess(player, home, now, picked);
        }
        return;
    }
    const letter = ALPHABET[buttonId];
    if (now.game.knows(letter)) {
        return;
    }
    if (!picked) {
        await guess(player, home, now, [letter]);
    } else if (picked.length === MOST_LETTERS) {
        player.sendMessage('You can only guess five letters.');
    } else if (!picked.includes(letter)) {
        picked.push(letter);
        player.outgoingPackets.updateWidgetString(BOARD, Child.GUESSED, picked.join(''));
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
    now.guessers = [];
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
