import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin, PluginHook } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { screenAmount } from '@plugins/npcs/screen-amount';
import { Mood } from '@plugins/quests/mesanim';
import { PLANK_SCREEN, PLANK_TYPES, type PlankType } from './sawmill.constants';

/**
 * The sawmill operator at the Varrock lumber yard: logs in, planks out, for a fee per plank, chosen on the 435's own
 * screen, which closes on the choice as the tanners' is recorded to. His greeting, his line for a player without the
 * logs and his neutral face are recorded (OSRS, cap73 and cap75: 590, 588); the rest is the OSRS wiki's
 * Transcript:Sawmill operator.
 */

// UNVERIFIED (MF-8): his lines other than those two recorded are OSRS's, from the wiki's transcript; RuneScape's text before
// 2017 differs, and could be 2006's. A 2006-07 video would settle it.
const OPERATOR = 'rs:sawmill_operator';
const COINS = 'rs:coins';

const openPlanks = (player: Player): void => {
    player.interfaceState.openWidget(PLANK_SCREEN, { slot: 'screen' });
};

const openSupplies = (player: Player): void => {
    findShop('rs:construction_supplies')?.open(player);
};

const says = async (player: Player, npc: Npc, line: string): Promise<void> => {
    await dialogue([player, { npc, key: 'operator' }], [operator => [Mood.neutral, line]]);
};

/** A choice on the screen: every plank asked for that there are logs for, or none when the coins fall short. */
const buyPlanks =
    (type: PlankType): buttonActionHandler =>
    async ({ player, buttonId }) => {
        player.interfaceState.closeAllSlots();
        const operator = activeWorld.findNpcsByKey(OPERATOR, player.instance.instanceId)[0];
        const asked = await screenAmount(player, PLANK_SCREEN, buttonId);
        if (!operator || asked === null) {
            return;
        }
        const logs = gameId(type.logs);
        const coins = gameId(COINS);
        const count = Math.min(asked, player.inventory.amount(logs));
        if (count < 1) {
            await says(player, operator, "You'll need to bring me some more logs.");
            return;
        }
        const cost = count * type.price;
        const purse = player.inventory.findIndex(coins);
        const held = player.inventory.items[purse]?.amount ?? 0;
        if (held < cost) {
            await says(player, operator, `Those planks cost ${cost} coins. You don't have enough money for all of them.`);
            return;
        }
        player.inventory.set(purse, held > cost ? { itemId: coins, amount: held - cost } : null);
        for (const slot of player.inventory.findAll(logs).slice(0, count)) {
            player.inventory.set(slot, { itemId: gameId(type.plank), amount: 1 });
        }
    };

const talkTo: npcInteractionActionHandler = async ({ player, npc }) => {
    let next: ((player: Player) => void) | undefined;
    await dialogue(
        [player, { npc, key: 'operator' }],
        [
            operator => [
                Mood.neutral,
                'Do you want me to make some planks for you? I can make planks from wood, oak, teak and mahogany logs. Or would you like to buy some other housing supplies?',
            ],
            options => [
                'Yes, please make me some planks.',
                [player => [Mood.neutral, 'Yes, please make me some planks.'], execute(() => (next = openPlanks))],
                'Can I buy some housing supplies?',
                [
                    player => [Mood.neutral, 'Can I buy some housing supplies?'],
                    operator => [Mood.neutral, 'Of course!'],
                    execute(() => (next = openSupplies)),
                ],
                "I'm good, thanks.",
                [
                    player => [Mood.neutral, "I'm good, thanks."],
                    operator => [
                        Mood.neutral,
                        "Well come back when you want some. You'll struggle to find quality planks anywhere but here!",
                    ],
                ],
            ],
        ],
    );
    next?.(player);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:varrock_sawmill_operator',
    hooks: [
        { type: 'npc_interaction', npcs: OPERATOR, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkTo },
        { type: 'npc_interaction', npcs: OPERATOR, options: 'buy-plank', walkTo: true, handler: ({ player }) => openPlanks(player) },
        { type: 'npc_interaction', npcs: OPERATOR, options: 'trade', walkTo: true, handler: ({ player }) => openSupplies(player) },
        ...PLANK_TYPES.map(
            (type): PluginHook => ({ type: 'button', widgetId: PLANK_SCREEN, buttonIds: [...type.buttons], handler: buyPlanks(type) }),
        ),
    ],
};

export default plugin;
