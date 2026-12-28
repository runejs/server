import { PASS } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { onDoorAxis, onTheirTurn, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { cleanupOf } from './favour';
import { asks, choose, say, says } from './talk';

/**
 * The hardwood grove, whose teak and mahogany Murcaily tends: 100 trading sticks each time one goes in (Jagex's Knowledge Base, article
 * 1987), asked for at the gate or paid at once by its second option, and nothing to come out. Whoever has not helped the village may go
 * in all the same, but not cut: the gate, the talk for that and the trees' line are recorded (OSRS, captures 1858 at 20684 and 1102 at
 * 17304).
 *
 * Whoever leaves without a log is asked whether they mean it (recorded three times: OSRS 1757 at 22020, 1858 at 20729, 3030 at 2579; the
 * RuneScape wiki of 2008 has the warning too).
 *
 * UNVERIFIED (CW-105): Murcaily's question to one who has helped, here his line of today for those who go in free with the price in it;
 * and what one hears who cannot pay. A film or a recording of each would settle it.
 */
const DOORS = { left: 9038, right: 9039, leftOpen: 9040, rightOpen: 9041 };
const DOOR_SOUND = 40;
const PRICE = 100;
const STICKS = 'rs:trading_sticks';
const TREES = ['rs:object/9034', 'rs:object/9036'];
const GROVE = { x: 2817, y: 3076, w: 14, h: 16, level: 0 };
const MURCAILY = 'rs:murcaily';

const LOGS = ['rs:teak_logs', 'rs:mahogany_logs'];

const goThrough = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    walkThroughDoubleDoor(player, object, DOORS, onDoorAxis(player, object), DOOR_SOUND);

const GET_OUT = 'Yes, I wanna get out of here!';
const STAY = 'Erk! No, I want to stay in the grove.';
/** Out for nothing; whoever has not a log on them is asked first. */
const goOut = async (action: ObjectInteractionAction): Promise<void> => {
    const { player } = action;
    if (!LOGS.some(log => player.inventory.has(log))) {
        let leaves = false;
        await dialogue(
            [player],
            [
                text => `You don't seem to have any Teak or Mahogany logs. Are you sure you wish to leave?`,
                options => [GET_OUT, [execute(() => (leaves = true))], STAY, []],
            ],
        );
        if (!leaves) {
            return;
        }
        try {
            await onTheirTurn(player);
        } catch {
            return;
        }
    }
    await goThrough(action);
};

const payAndGoIn = async (action: ObjectInteractionAction): Promise<void> => {
    const { player } = action;
    // A box is answered between two ticks: paid as they step in, so that nobody pays who has left meanwhile
    try {
        await onTheirTurn(player);
    } catch {
        return;
    }
    const purse = player.inventory.findIndex(gameId(STICKS));
    const held = purse === -1 ? 0 : player.inventory.amountInStack(purse);
    if (held < PRICE) {
        player.sendMessage(`You need ${PRICE} trading sticks to enter the Hardwood Grove.`);
        return;
    }
    if (held === PRICE) {
        player.removeItem(purse);
    } else {
        player.inventory.set(purse, { itemId: gameId(STICKS), amount: held - PRICE });
    }
    player.playSound('rs:sound/tbcu_wooden_money');
    await goThrough(action);
};

const ANYWAY = 'I just want to go in anyway.';
const PAY = `I'll pay ${PRICE} trading sticks.`;
const PASS_BY = "Nah thanks, I'll give it a miss at the moment I think.";

const gate =
    (atOnce: boolean) =>
    async (action: ObjectInteractionAction): Promise<void> => {
        const { player, object } = action;
        if (onDoorAxis(player, object)) {
            await goOut(action);
            return;
        }
        const talk = { player, npc: MURCAILY };
        const { paid } = cleanupOf(player);
        if (paid && atOnce) {
            await payAndGoIn(action);
            return;
        }
        const heard = await say(
            talk,
            says(
                paid
                    ? `Hey there, you wanna go in there to chop da special wood, for you my friend, it's ${PRICE} trading sticks!`
                    : "Hey there! You can't chop those trees until you've helped out around our village!",
            ),
        );
        const goIn = paid ? PAY : ANYWAY;
        const chosen = heard ? await choose(talk, goIn, PASS_BY) : undefined;
        if (chosen === PASS_BY) {
            await say(talk, asks(PASS_BY), says('Fair enough, pop back if you change your mind.'));
        } else if (chosen === goIn && (await say(talk, asks(goIn)))) {
            await payAndGoIn(action);
        }
    };

const mayCut = (player: Player): boolean => !!cleanupOf(player).paid || !areaContains(GROVE, player.position);
const tree = ({ player }: ObjectInteractionAction): typeof PASS | void => {
    if (mayCut(player)) {
        return PASS;
    }
    void dialogue(
        [player],
        [
            text =>
                'You need to have helped clean up Tai Bwo Wannai village before cutting down these trees.  You should leave through the gates into the main village.',
        ],
    );
};

const plugin: ContentPlugin = {
    pluginId: 'rs:tai_bwo_cleanup_grove',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: ['rs:object/9038', 'rs:object/9039'],
            options: 'open',
            walkTo: true,
            handler: gate(false),
        },
        {
            type: 'object_interaction',
            objectIds: ['rs:object/9038', 'rs:object/9039'],
            options: 'quick-pay(100)',
            walkTo: true,
            handler: gate(true),
        },
        { type: 'object_interaction', objectIds: TREES, options: 'chop down', walkTo: true, priority: 10, mayPass: true, handler: tree },
    ],
};

export default plugin;
