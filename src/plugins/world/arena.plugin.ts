import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { playerDeathRulesActionHandler } from '@engine/action/pipe/player-death-rules.action';
import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { holdItems, keepersOf, reclaimItems } from './held-items';

/**
 * The NPCs that hold something for some player: the reclaim hook answers only these, so every other NPC is left to
 * its own hooks. Filled as items are held and as players who left items behind log in.
 */
const keepers: string[] = [];

const knowKeeper = (keeper: string): void => {
    if (!keepers.includes(keeper)) {
        keepers.push(keeper);
    }
};

/**
 * A player dying in an arena: marked before the respawn moves them, so the arena closes as a death rather than as
 * any other teleport, unless its rules keep them in it. Runs ahead of the respawn's own death hook.
 */
const dying: playerDeathActionHandler = ({ player, rules }) => {
    if (!rules.staysInArena) {
        player.arena?.markDying();
    }
};

/**
 * An arena's death: the player comes back where the arena opened, and what they lose goes to the arena's keeper
 * rather than the floor; an arena without a keeper takes nothing. An `ordinary` arena's death is any death: the
 * player comes back where any death brings them, and what they lose falls on the tile in the shared world, the copy
 * being gone by the time they could walk back for it.
 */
const arenaDeathRules: playerDeathRulesActionHandler = ({ player, rules }) => {
    const arena = player.arena;
    if (!arena) {
        return;
    }
    if (!arena.keeper && arena.death === 'ordinary') {
        rules.dropIn = activeWorld.globalInstance;
        return;
    }
    rules.respawnAt = arena.returnPosition;
    const keeper = arena.keeper;
    if (keeper) {
        knowKeeper(keeper);
        rules.onLost = lost => holdItems(player, keeper, lost);
    } else {
        rules.dropItems = false;
    }
};

/**
 * Talking to a keeper hands back what it holds, without a conversation of its own: the keeper may be in a quest's
 * cast, whose talk plays as well. So its hook does not declare `mayPass`, as ordinary talk does: behind a quest that
 * answers, the player would never get their things.
 */
const reclaim: npcInteractionActionHandler = ({ player, npc }) => {
    const returned = reclaimItems(player, npc.key);
    if (!returned.length) {
        return;
    }
    npc.say('I kept these safe for you.');
    player.sendMessage(`${npc.name} hands back what you left behind.`);
    if (keepersOf(player).includes(npc.key)) {
        player.sendMessage('You have no room for the rest; come back for it.');
    }
};

const onLogin: playerInitActionHandler = ({ player }) => keepersOf(player).forEach(knowKeeper);

const plugin: ContentPlugin = {
    pluginId: 'rs:arenas',
    hooks: [
        { type: 'player_death', priority: 100, handler: dying },
        { type: 'player_death_rules', handler: arenaDeathRules },
        { type: 'npc_interaction', npcs: keepers, options: 'talk-to', walkTo: true, handler: reclaim },
        { type: 'player_init', handler: onLogin },
    ],
};

export default plugin;
