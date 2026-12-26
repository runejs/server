import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { askAmount } from '@engine/world/actor/player/item-amount';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { red } from '@plugins/quests/journal-text';
import { coinsHeld } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import { modeOf } from './dungeon';
import { isGuarded } from './guards.plugin';
import { type Home, homeOf } from './home';
import type { OwnedRoom } from './owned-house';
import { withCommas } from './prizes';
import { moveCoins } from './purses';
import { piecesOf } from './rooms';

/**
 * The chest of a treasure room, "holder of a reward for players who complete your dungeon": its owner fills it, and once its guardian is conquered "the first
 * person to open the chest will receive the prize" (Jagex's manual, article 2575, 28 August 2006). The words, gestures, sounds and ticks are the owner's
 * recorded ones (OSRS, rsprox 2902, 2904).
 *
 * UNVERIFIED (MF-167): what a guest is told: the winner here what the owner is who takes the coins out, one who has not killed the guardian or comes while the
 * mode is off a line of ours; and how long "a few minutes" are, the OSRS wiki's five. A film of 2006-07 of a dungeon won, and one of a chest filled, would
 * settle them.
 */
const NOT_YET = 'You must defeat the guardian of the treasure first.';
const SHUT = 'The chest can only be opened in challenge mode.';
/** Whichever chest it is: more only since 2023 (the changes on the OSRS wiki's pages of all five). */
const HOLDS = 1500;
const WAIT_TICKS = 500;

const chests = piecesOf('treasure_room', 'treasure');
const COINS = 'rs:coins';
/** human_lockedchest, and emote_cry over an empty one. */
const OPENS = 537;
const CRIES = 860;
const Sound = { UNLOCK: 'rs:sound/unlock', COINS: 2114 };
const OPEN_TICKS = 9;

const box = (player: Player, line: string): Promise<unknown> => dialogue([player], [text => line]);

/** The lid each chest was last opened with, which alone shuts it. */
const lids = new WeakMap<OwnedRoom, symbol>();
const openLid = (home: Home, room: OwnedRoom, chest: LandscapeObject): void => {
    const spot = home.spotAt(chest);
    const standing = home.standingOn(chest);
    if (!spot || !standing) {
        return;
    }
    const lid = Symbol('lid');
    lids.set(room, lid);
    if (chests.some(({ objects }) => objects[0] === standing.objectId)) {
        home.swap(standing, standing.objectId + 1);
    }
    void schedule(OPEN_TICKS).then(() => {
        if (lids.get(room) === lid) {
            home.showSpot(room, spot);
        }
    });
};

/** When each house's owner may add coins again. */
const filled = new WeakMap<Player, number>();

const add = async (player: Player, home: Home, room: OwnedRoom, chest: LandscapeObject): Promise<void> => {
    if (player.tickQueue.currentTick < (filled.get(player) ?? 0)) {
        await box(player, 'After you add coins to a chest, you must wait a few minutes before doing so again.');
        return;
    }
    openLid(home, room, chest);
    const amount = Math.min((await askAmount(player)) ?? 0, coinsHeld(player));
    if (amount === 0 || homeOf(player) !== home || modeOf(home)) {
        return;
    }
    const { house } = home;
    if ((house.treasure ?? 0) + amount > HOLDS) {
        await box(player, `The treasure chest can only store ${withCommas(HOLDS)} coins.`);
        return;
    }
    if (!moveCoins(player, 'pack', home.owner, 'treasure', amount)) {
        return;
    }
    filled.set(player, player.tickQueue.currentTick + WAIT_TICKS);
    player.playSound(Sound.COINS);
    await box(player, `You add ${withCommas(amount)} coins.`);
};

/** Takes out all there is. An empty chest is wept over a tick later; what was in it, if anything. */
const take = async (player: Player, home: Home, room: OwnedRoom, chest: LandscapeObject): Promise<number> => {
    const { house } = home;
    openLid(home, room, chest);
    player.playAnimation(OPENS);
    player.playSound(Sound.UNLOCK);
    const amount = house.treasure ?? 0;
    if (!amount) {
        await player.delayManager.scriptDelay(0);
        player.sendMessage('The prize chest is empty.');
        player.playAnimation(CRIES);
        return 0;
    }
    if (!player.inventory.canFit({ itemId: gameId(COINS), amount })) {
        player.sendMessage("You don't have any free inventory space.");
        return 0;
    }
    if (!moveCoins(home.owner, 'treasure', player, 'pack', amount)) {
        return 0;
    }
    player.sendMessage(`In the chest you find ${withCommas(amount)} coins!`);
    return amount;
};

const open: objectInteractionActionHandler = async ({ player, object }) => {
    const home = homeOf(player);
    const room = home?.roomOf(object);
    if (!home || !room || player.delayManager.isDelayed()) {
        return;
    }
    if (home.owner !== player) {
        if (!modeOf(home) || isGuarded(home, room)) {
            player.sendMessage(modeOf(home) ? NOT_YET : SHUT);
            return;
        }
        const won = await take(player, home, room, object);
        if (won) {
            await schedule(1);
            home.owner.sendMessage(`${player.displayName} has reached the treasure: Coins x ${withCommas(won)}`);
        }
        return;
    }
    if (modeOf(home)) {
        player.sendMessage('Only guests can open the chest when the house is in challenge mode.');
        return;
    }
    openLid(home, room, object);
    let choice: 'add' | 'take' | undefined;
    await dialogue(
        [player],
        [
            text => `Amount of treasure: ${red(withCommas(home.house.treasure ?? 0))}`,
            options => ['Add coins', [execute(() => (choice = 'add'))], 'Take coins', [execute(() => (choice = 'take'))]],
        ],
    );
    if (choice && homeOf(player) === home && !modeOf(home)) {
        await (choice === 'add' ? add : take)(player, home, room, object);
    }
};

export default {
    pluginId: 'rs:house_treasure',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: chests.flatMap(({ objects }) => objects),
            options: 'open',
            walkTo: true,
            handler: open,
        },
    ],
} satisfies ContentPlugin;
