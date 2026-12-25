import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { type Try, fishAs, kindOfSpot } from '@plugins/skills/fishing/fishing.plugin';
import { addRandomEvent, eventOver } from './core/events';
import { turnSpot, whatItWas } from './core/spots';

/**
 * The whirlpool a fishing spot turns into for a minute: "Whirlpools can suck your fishing equipment straight out of your hands"
 * (Jagex's article, 2 November 2006). Whoever was fishing there stops, and loses nothing but by fishing on in it: Lost City 377's
 * note of a film (ji4qvtcLKpI, 14 April 2007; macro_event_whirlpool.rs2). The four whirlpools of the cache have the options of the
 * four kinds of spot of 2004; no other turns into one.
 *
 * UNVERIFIED (MR-48): that the tool goes at the fifth try, and that nothing is said. Both are Lost City's, the first its guess. A film
 * of a tool being lost would settle them.
 */
const WHIRLPOOLS: Record<string, string | undefined> = {
    fresh: 'rs:fishing_spot:403',
    salt: 'rs:fishing_spot:404',
    'cage-harpoon': 'rs:fishing_spot:405',
    'net-harpoon': 'rs:fishing_spot:406',
};
const TURNS_TICKS = 60;
const TRIES_UNTIL_IT_TAKES = 5;

/** How often each player has tried a whirlpool since one last took something (Lost City's %macro_whirlpool_counter). */
const tried = new WeakMap<Player, number>();

const takesTheTool: Try = (player, tool) => {
    const tries = (tried.get(player) ?? 0) + 1;
    if (tries < TRIES_UNTIL_IT_TAKES) {
        tried.set(player, tries);
        return;
    }
    tried.delete(player);
    const slot = player.inventory.findIndex(gameId(tool));
    if (slot !== -1) {
        player.playSound('rs:sound/watersplash');
        player.inventory.remove(slot);
    }
};

addRandomEvent({
    key: 'whirlpool',
    comesOf: ({ work, npc }) => work === 'fishing' && WHIRLPOOLS[kindOfSpot(npc?.key ?? '') ?? ''] !== undefined,
    begin: (player, turn) => {
        const spot = turn?.npc;
        const whirlpool = WHIRLPOOLS[kindOfSpot(spot?.key ?? '') ?? ''];
        if (!spot || !whirlpool || !turnSpot(spot, whirlpool, TURNS_TICKS)) {
            return false;
        }
        // UNVERIFIED (MT-64), heard in no recording and on no film: whirlpool by Lost City 377 alone.
        player.playSound('rs:sound/whirlpool');
        eventOver(player);
        return true;
    },
});

const fishOn = ({ player, npc, option }: NpcInteractionAction) => {
    const was = whatItWas(npc);
    return was && fishAs(player, npc, was, { option }, takesTheTool);
};

const useOn = ({ player, npc, item }: ItemOnNpcAction) => {
    const was = whatItWas(npc);
    return was ? fishAs(player, npc, was, { tool: item.itemId }, takesTheTool) : undefined;
};

const npcs = Object.values(WHIRLPOOLS).filter(key => key !== undefined);

export default {
    pluginId: 'rs:random_event_whirlpool',
    hooks: [
        { type: 'npc_interaction', npcs, options: ['net', 'bait', 'lure', 'cage', 'harpoon'], walkTo: true, handler: fishOn },
        { type: 'item_on_npc', npcs, walkTo: true, handler: useOn },
    ],
} satisfies ContentPlugin;
