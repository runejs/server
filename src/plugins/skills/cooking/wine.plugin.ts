import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { wine } from '../../../../data/config/cooking-recipes.json';
import { give, makeByHand } from './by-hand';

/**
 * Wine: grapes squeezed into a jug of water, which ferments a while after the last jug was filled, all of it at once,
 * in the bank too (data/config/cooking-recipes.json, after 2004scape's wine.rs2 and OSRS recording cap91).
 */
const { makes: FERMENTING } = wine.fill;
const [LOW, HIGH] = wine.odds;

/** The bank's wine is rolled in this many equal lots, and what is left over a jug at a time. */
const BANK_LOTS = 15;

/** The jug each player filled last: only its time counts, as every new jug starts the time again. */
const lastFilled = new WeakMap<Player, symbol>();

const turnsOutGood = (player: Player): boolean => statRandom(player.skills.getLevel(Skill.COOKING), LOW, HIGH);

const fermentCarried = (player: Player): number => {
    let good = 0;
    for (let jugs = player.inventory.amount(FERMENTING); jugs > 0; jugs--) {
        const drinkable = turnsOutGood(player);
        player.removeFirstItem(FERMENTING);
        give(player, [drinkable ? wine.good : wine.bad]);
        good += drinkable ? 1 : 0;
    }
    return good;
};

const fermentBanked = (player: Player): number => {
    const { bank } = player;
    const slot = bank.findIndex(FERMENTING);
    if (slot === -1) {
        return 0;
    }
    const jugs = bank.amountInStack(slot);
    const lot = Math.floor(jugs / BANK_LOTS);
    const rolls = [...Array<number>(lot > 0 ? BANK_LOTS : 0).fill(lot), ...Array<number>(jugs % BANK_LOTS).fill(1)];
    const good = rolls.reduce((sum, amount) => sum + (turnsOutGood(player) ? amount : 0), 0);
    const outcome = [
        { key: wine.good, amount: good },
        { key: wine.bad, amount: jugs - good },
    ].filter(({ amount }) => amount > 0);
    // UNVERIFIED (CK-83b): a bank with no room for what the wine becomes keeps it fermenting, rather than lose it. Our own
    // choice; no source says what the game did. A player's account or a video would settle it
    const newSlots = outcome.filter(({ key }) => !bank.has(key)).length;
    if (newSlots > bank.getOpenSlotCount() + 1) {
        return 0;
    }
    bank.remove(slot);
    outcome.forEach(({ key, amount }) => bank.addStacking({ itemId: findItem(key)!.gameId, amount }));
    return good;
};

/**
 * Starts the time again; when it is up, all the player's wine ferments. A window that is open holds it back.
 *
 * UNVERIFIED (CW-129): that a window does and a talk does not. Lost City 377's plain timer waits for both, as five others of its do that OSRS records
 * going on. A recording of wine that ferments with either open would settle it.
 */
const startFermenting = (player: Player): void => {
    const jug = Symbol('jug');
    lastFilled.set(player, jug);
    player.tickQueue.requestTicks({ ticks: wine.ticks, type: QueueType.NORMAL }).then(
        () => {
            if (lastFilled.get(player) !== jug) {
                return;
            }
            const good = fermentBanked(player) + fermentCarried(player);
            if (good > 0) {
                player.skills.addExp(Skill.COOKING, good * wine.experience);
            }
        },
        // Logged out: it starts again at the next login
        () => undefined,
    );
};

const squeeze: itemOnItemActionHandler = async ({ player }) => {
    if (await makeByHand(player, wine.fill)) {
        startFermenting(player);
    }
};

const onLogin: playerInitActionHandler = ({ player }) => {
    if (player.inventory.has(FERMENTING) || player.bank.has(FERMENTING)) {
        startFermenting(player);
    }
};

const [grapes, jugOfWater] = wine.fill.use;

const plugin: ContentPlugin = {
    pluginId: 'rs:cooking_wine',
    hooks: [
        { type: 'item_on_item', items: [{ item1: grapes, item2: jugOfWater }], handler: squeeze },
        { type: 'player_init', handler: onLogin },
    ],
};

export default plugin;
