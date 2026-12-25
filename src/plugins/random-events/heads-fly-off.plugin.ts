import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { bestPickaxe } from '@plugins/skills/mining/pickaxes';
import { bestAxe } from '@plugins/skills/woodcutting/axes';
import { treeFor } from '@plugins/skills/woodcutting/woodcutting.constants';
import { addRandomEvent, eventOver } from './core/events';
import {
    AXE_HANDLE,
    AXE_TOOLS,
    type HeadFlight,
    PICKAXE_HANDLE,
    PICKAXE_TOOLS,
    headFliesOff,
    landingFor,
    mendsWith,
    toolOf,
} from './core/tools';

/**
 * The head of a pickaxe or an axe flies off as it is swung and lands some tiles away: "Just pick up the head, re-attach it, and
 * away you go", though it "is only hidden from other players for a limited time" (Jagex's article, 2 November 2006). It lies where
 * the player can walk to it. The rest is Lost City 377's (macro_event_lost_pickaxe.rs2, macro_event_lost_axe.rs2).
 *
 * A rake and a spade lose theirs over a farming patch: the cache has their heads and handles, and a sound for the rake.
 *
 * UNVERIFIED (MR-87): how that looks. Here it is their ordinary swing, and the head lies there without having been seen to fly, as the cache
 * has nothing that flies but My Arm's; and nothing is said. A film of a rake that breaks would settle it.
 */
const flies = (player: Player, flight: HeadFlight | undefined): boolean => {
    const lands = flight && landingFor(player);
    if (!flight || !lands) {
        return false;
    }
    void headFliesOff(player, flight, lands).finally(() => eventOver(player));
    return true;
};

addRandomEvent({
    key: 'pickaxe head',
    comesOf: ({ work }) => work === 'mining',
    begin: player => {
        const tool = toolOf(PICKAXE_TOOLS, bestPickaxe(player)?.itemId);
        return flies(
            player,
            // human_mining_pickaxe_handle, pickaxe_travel_spotanim
            tool && { tool, handle: PICKAXE_HANDLE, animation: 642, graphic: 309, says: 'You swing your pick at the rock.' },
        );
    },
});

addRandomEvent({
    key: 'axe head',
    // Jungle is cut with a machete, which stays whole
    comesOf: ({ work, object }) => work === 'woodcutting' && treeFor(object?.objectId ?? -1)?.tool === 'axe',
    begin: player => {
        const tool = toolOf(AXE_TOOLS, bestAxe(player)?.itemId);
        // human_woodcutting_axe_handle, bronze_taxe_launch
        return flies(player, tool && { tool, handle: AXE_HANDLE, animation: 644, graphic: 43, says: 'You swing your axe at the tree.' });
    },
});

/** Of a farmer's tools, the two that are swung. */
const FARMING_TOOLS = [
    // UNVERIFIED (MT-64), heard in no recording and on no film: rake_breaks by Jagex's name for the sound alone.
    { tool: { whole: 'rs:rake', head: 'rs:rake_head' }, handle: 'rs:rake_handle', animation: 2273, sound: 'rs:sound/rake_breaks' },
    { tool: { whole: 'rs:spade', head: 'rs:spade_head' }, handle: 'rs:spade_handle', animation: 830 },
];
for (const flight of FARMING_TOOLS) {
    const { whole } = flight.tool;
    addRandomEvent({
        key: `${whole.slice('rs:'.length)} head`,
        comesOf: ({ work, tool }) => work === 'farming' && tool === whole,
        begin: player => flies(player, flight),
    });
}

export default {
    pluginId: 'rs:random_event_heads_fly_off',
    hooks: [
        ...mendsWith(PICKAXE_HANDLE, PICKAXE_TOOLS),
        ...mendsWith(AXE_HANDLE, AXE_TOOLS),
        ...FARMING_TOOLS.flatMap(({ handle, tool }) => mendsWith(handle, [tool])),
    ],
} satisfies ContentPlugin;
