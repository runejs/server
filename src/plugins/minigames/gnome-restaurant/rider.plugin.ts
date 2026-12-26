import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { freeTileAround } from '@plugins/combat/core/squares';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { plainTalk } from '@plugins/npcs/talk/plain-talk';
import { Mood } from '@plugins/quests/mesanim';
import { box, take } from '@plugins/skills/cooking/by-hand';
import { MENU } from './menu';
import { piecesOf, spendCredits } from './orders';
import { TOKEN } from './token';

/**
 * The free delivery token: Activate, and a gnome on a terrorchick brings a piece of gnome food for every twelve credits, "after a
 * short wait" (Jagex's manual of 2006, article 2745). The words are the OSRS wiki's Transcript:Reward token (Gnome Restaurant)
 * (rev 15246206), the jingle its Gnome Delivery's, at that number in the 435 cache too. The credits go with the food, so an order
 * that finds nobody costs a new token and nothing more.
 */
// UNVERIFIED (MT-52): how long the wait is ("about a five-second delay", the RuneScape wiki), how far off the rider comes in, how
// often they shout, and that `aluft_gnome_delivery_package` (4543) with `aluft_gnome_delivery_gnome_box` (766) is the handing over. A
// recording of a delivery would settle them.
const RIDER = 'rs:mounted_terrorchick_gnome';
const FINDS_AFTER = 8;
const GIVES_UP_AFTER = 100;
const COMES_IN = { from: 3, to: 6 };
const LOSES_SIGHT = 14;
const SHOUTS_EVERY = 6;
const HANDS_OVER = 4543;
const HANDED_BOX = 766;
const LEAVES_AFTER = 6;
const JINGLE = 'rs:jingle_111';

const isOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

const isBeside = (npc: Npc, player: Player): boolean =>
    npc.position.level === player.position.level &&
    Math.max(Math.abs(npc.position.x - player.position.x), Math.abs(npc.position.y - player.position.y)) === 1;

const isNear = (npc: Npc, player: Player): boolean =>
    npc.position.level === player.position.level && npc.position.distanceBetween(player.position) <= LOSES_SIGHT;

const deliver = async (player: Player, rider: Npc): Promise<void> => {
    const pieces = piecesOf(player);
    spendCredits(player, pieces);
    rider.face(player);
    rider.say(`Here you go ${player.displayName}, your food delivery - still warm!`);
    rider.playAnimation(HANDS_OVER);
    rider.playGraphics({ id: HANDED_BOX, delay: 0, height: 0 });
    player.music.jingle(JINGLE);
    for (let piece = 0; piece < pieces; piece++) {
        const { dish } = MENU[randomBetween(0, MENU.length - 1)];
        giveOrDrop(player, { itemId: gameId(dish), amount: 1 });
    }
    await schedule(LEAVES_AFTER);
};

/** Rides up to the player and hands over their food; false when they moved out of reach, or there was no time left. */
const rideUp = async (player: Player, rider: Npc, until: number): Promise<boolean> => {
    let stoodStill = 0;
    for (let ticks = 0; activeWorld.currentTick < until; ticks++) {
        if (!isOnline(player) || !isNear(rider, player)) {
            return false;
        }
        if (isBeside(rider, player)) {
            await deliver(player, rider);
            return true;
        }
        if (ticks > 0 && ticks % SHOUTS_EVERY === 0) {
            const shouts = [`Aluft Aloft delivery for ${player.displayName}!!!`, `Make Way! Package for ${player.displayName}!!!`];
            rider.say(stoodStill > 2 ? `Hey, ${player.displayName}, I can't get to you!` : shouts[randomBetween(0, shouts.length - 1)]);
        }
        const from = rider.position;
        rider.walkTo(player);
        await schedule(1);
        stoodStill = rider.position.equals(from) ? stoodStill + 1 : 0;
    }
    return false;
};

const bring = async (player: Player): Promise<void> => {
    await schedule(FINDS_AFTER);
    const until = activeWorld.currentTick + GIVES_UP_AFTER;
    while (activeWorld.currentTick < until && isOnline(player)) {
        const at = freeTileAround(player, player.position, COMES_IN.from, COMES_IN.to);
        if (!at) {
            await schedule(1);
            continue;
        }
        const rider = await activeWorld.spawnNpc(RIDER, at, 'SOUTH', 0, player.instance, { respawn: false });
        rider.say(`Delivery for ${player.displayName}!!!`);
        let brought = false;
        try {
            brought = await rideUp(player, rider, until);
        } finally {
            rider.despawn();
        }
        if (brought) {
            return;
        }
        await schedule(1);
    }
    if (isOnline(player)) {
        player.sendMessage(`Your food order has timed out. Make sure you're somewhere it can be delivered!`);
    }
};

const activate = ({ player }: ItemInteractionAction): void => {
    if (piecesOf(player) === 0 || !take(player, [TOKEN])) {
        return;
    }
    player.sendMessage('You have made your order, please be patient while the gnome finds you.');
    void bring(player);
};

const check = ({ player }: ItemInteractionAction): Promise<void> =>
    box(player, `You can use this token to order gnome food to deliver. You can currently order ${piecesOf(player)} items.`);

export default {
    pluginId: 'rs:gnome_delivery_rider',
    hooks: [
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: TOKEN, options: 'check', handler: check },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: TOKEN, options: 'activate', handler: activate },
        plainTalk(RIDER, [
            npc => [
                Mood.happy,
                `Hello, I'm a happy smiling food delivery gnome. If you are interested in delivering food, and earning a free delivery yourself then go and talk to Aluft Gianne jnr. in the Tree Gnome Stronghold.`,
            ],
            npc => [Mood.happy, `Have a nice day.`],
        ]),
    ],
} as ContentPlugin;
