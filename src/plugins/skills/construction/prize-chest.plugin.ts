import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import { askAmount } from '@engine/world/actor/player/item-amount';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { coinsHeld } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import { type Home, homeOf } from './home';
import { PRIZE_KEY, chestSays, mostIn, withCommas } from './prizes';
import { moveCoins } from './purses';
import { piecesOf } from './rooms';

/**
 * The games room's prize chest: its owner, in building mode, or a winner's key takes all the coins out, and to anybody else it says how it stands, and
 * offers to add some ("anyone can add coins to the chest": Jagex's manual, article 2565, 28 August 2006). The words and the sounds are recorded (OSRS,
 * rsprox 2745 and 2749).
 *
 * UNVERIFIED (MF-155): that nobody has to wait between adding coins twice. In OSRS it is "a few minutes", and how many nobody has recorded. That a guest is
 * asked as the owner is: only an owner's chest is recorded, and Jagex's line above says anyone.
 */
const CHESTS = piecesOf('games_room', 'storage').flatMap(({ objects }) => objects);
const COINS = 'rs:coins';
/** chest_open and coins_jingle_1 */
const Sound = { OPENS: 52, COINS: 2114 };
const HEARD = 5;
const OPEN_TICKS = 4;

const box = (player: Player, line: string): Promise<unknown> => dialogue([player], [text => line]);

/** The chest is opened, and shut again after four ticks. */
const reachIn = (player: Player, home: Home, chest: LandscapeObject, ...ids: number[]): void => {
    const at = new Position(chest.x, chest.y, chest.level);
    // human_openchest; OSRS has a newer one
    player.playAnimation(536);
    ids.forEach(id => activeWorld.playLocationSound(at, player.instance.instanceId, id, 1, HEARD));
    const [room, spot] = [home.roomOf(chest), home.spotAt(chest)];
    const standing = home.standingOn(chest);
    if (room && spot && standing && CHESTS.includes(standing.objectId)) {
        // Each chest's open form is the object before it
        home.swap(standing, standing.objectId - 1);
        void schedule(OPEN_TICKS).then(() => home.showSpot(room, spot));
    }
};

const add = async (player: Player, home: Home, chest: LandscapeObject): Promise<void> => {
    const wanted = await askAmount(player);
    const amount = Math.min(wanted ?? 0, coinsHeld(player));
    if (amount === 0 || homeOf(player) !== home) {
        return;
    }
    const { house } = home;
    const most = mostIn(house);
    if ((house.prize ?? 0) + amount > most) {
        await box(player, `That chest can only store ${withCommas(most)} coins.`);
        return;
    }
    if (!moveCoins(player, 'pack', home.owner, 'prize', amount)) {
        return;
    }
    reachIn(player, home, chest, Sound.OPENS, Sound.COINS);
    await box(player, `You add ${withCommas(amount)} coins.`);
};

const take = async (player: Player, home: Home, chest: LandscapeObject, withKey: boolean): Promise<void> => {
    const { prize } = home.house;
    if (!prize) {
        return;
    }
    if (!player.inventory.canFit({ itemId: gameId(COINS), amount: prize })) {
        player.sendMessage("You don't have any free inventory space.");
        return;
    }
    if (!moveCoins(home.owner, 'prize', player, 'pack', prize)) {
        return;
    }
    if (withKey) {
        player.removeFirstItem(PRIZE_KEY);
    }
    reachIn(player, home, chest, Sound.OPENS);
    await box(player, 'You take the prize.');
};

/** Has the player choose one of these, and says whether it was the first. */
const isFirst = async (player: Player, first: string, second: string, title?: string): Promise<boolean | null> => {
    let chosen: boolean | null = null;
    const rows = [first, [execute(() => (chosen = true))], second, [execute(() => (chosen = false))]] satisfies [
        string,
        DialogueTree,
        string,
        DialogueTree,
    ];
    await dialogue([player], [options => (title ? titled(title, rows) : rows)]);
    return chosen;
};

const open: objectInteractionActionHandler = async ({ player, object }) => {
    const home = homeOf(player);
    if (!home) {
        return;
    }
    const building = home.owner === player && home.building;
    if (home.house.prize && building) {
        const takes = await isFirst(player, 'Take prize', 'Add coins');
        if (takes !== null && homeOf(player) === home) {
            await (takes ? take(player, home, object, false) : add(player, home, object));
        }
        return;
    }
    if (home.house.prize && player.inventory.has(PRIZE_KEY)) {
        await take(player, home, object, true);
        return;
    }
    await box(player, chestSays(home));
    if (homeOf(player) === home && (await isFirst(player, 'Yes', 'No', 'Add coins to the prize chest?'))) {
        await add(player, home, object);
    }
};

export default {
    pluginId: 'rs:house_prize_chest',
    hooks: [{ type: 'object_interaction', objectIds: CHESTS, options: 'open', walkTo: true, handler: open }],
} satisfies ContentPlugin;
