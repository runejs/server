import { gameId } from '@engine/config/item-keys';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { red } from '@plugins/quests/journal-text';
import type { Home } from './home';
import type { OwnedHouse } from './owned-house';
import { piecesOf } from './rooms';

/**
 * The prize for a game in the games room: coins in its chest, which "anyone can add", offered by the owner as they start a game; the winner gets a key to it
 * (Jagex's manual, article 2565, 28 August 2006). The question, the key's line and what the chest says are recorded (OSRS, rsprox 2745, 2749, 2756).
 */
export type HouseGame =
    | 'hoop_and_stick'
    | 'dartboard'
    | 'archery_target'
    | 'hangman'
    | 'jester'
    | 'magical_balance'
    | 'attack_stone'
    | 'treasure_hunt';

/** Who a prize goes to, as the chest has it. */
const GOES_TO: Record<HouseGame, string> = {
    hoop_and_stick: 'the winner of the stick-and-hoop game',
    dartboard: 'the winner of the darts game',
    archery_target: 'the winner of the archery game',
    hangman: 'the winner of the hangman game',
    jester: 'the winner of the mime game',
    magical_balance: 'whoever balances the elemental balance',
    attack_stone: 'whoever destroys the attack stone',
    treasure_hunt: 'whoever finds the treasure fairy',
};

export const PRIZE_KEY = 'rs:prize_key';
/** ping */
const KEY_SOUND = 933;

/** The most coins each chest holds: as it was until 1 March 2023 (the OSRS wiki). */
const HOLDS = [500, 1000, 1500];
const CHESTS = piecesOf('games_room', 'storage');
const chestIn = ({ rooms }: OwnedHouse): number => CHESTS.findIndex(({ key }) => rooms.some(({ pieces }) => pieces.storage === key));
/** How many coins a house's chest holds at most. */
export const mostIn = (house: OwnedHouse): number => HOLDS[chestIn(house)] ?? 0;

export const withCommas = (coins: number): string => coins.toLocaleString('en-US');

/** The game a prize is offered for, by the house somebody is in. */
const offered = new WeakMap<Home, HouseGame>();

/** What the chest says to one who may not open it. */
export const chestSays = (home: Home): string => {
    const game = offered.get(home);
    return (
        `You must have a prize key or be in building mode to take the prize. Prize amount: ${red(withCommas(home.house.prize ?? 0))}. ` +
        (game ? `The prize will be awarded to ${GOES_TO[game]}.` : 'No game is currently being played for the prize.')
    );
};

/** Asks the owner, who starts a game, whether the prize in the chest is for its winner, if there is one and it is not offered for another. */
export const offerPrize = async (player: Player, home: Home, game: HouseGame): Promise<void> => {
    if (home.owner !== player || !home.house.prize || chestIn(home.house) < 0 || offered.has(home)) {
        return;
    }
    let yes = false;
    await dialogue([player], [options => titled('Offer the prize for this game?', ['Yes', [execute(() => (yes = true))], 'No', []])]);
    if (yes && home.house.prize && !offered.has(home)) {
        offered.set(home, game);
    }
};

/** A game is over: its winner gets the key, if the prize was for it; without one the prize waits for another. */
export const endGame = (home: Home, game: HouseGame, winner?: Player): void => {
    if (offered.get(home) !== game) {
        return;
    }
    offered.delete(home);
    if (winner) {
        giveOrDrop(winner, { itemId: gameId(PRIZE_KEY), amount: 1 });
        winner.playSound(KEY_SOUND);
        winner.sendMessage('A little key appears in your pack!');
    }
};
