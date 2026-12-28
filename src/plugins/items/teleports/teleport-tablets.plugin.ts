import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { animationIds } from '@engine/world/config/animation-ids';
import type { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { NO_HOUSE, Teleports, landingOf, teleportQuestLocked, tooDeepInTheWilderness } from '@plugins/buttons/magic-teleports.plugin';
import { depart } from '@plugins/combat/core/departure';
import { teleportBlocked } from '@plugins/combat/core/teleblock';
import { houseOf } from '@plugins/skills/construction/owned-house';
import { arriveHome } from '@plugins/skills/construction/visits';
import { breakFragile, breakRum, landByTeleport } from './crossing';

/**
 * Teleport tablets (31 May 2006, with player-owned houses), broken from the inventory: recorded six times out of six
 * (plans/server/review/combat-hits.md TT-1..TT-5): the player smashes it (4069) with `poh_tablet_break_teleport` (965,
 * delay 15), two ticks on draws the magic in (4071, with 678 at their feet), and two more on arrives, the animation
 * cleared: a tick slower than the spell. No Magic level, no XP; the tablet goes only if the teleport does; the
 * Wilderness and Tele Block stop it as they stop the spell, with the spell's words. Each goes where its spell does.
 * A quest that keeps the spell keeps its tablet too: Ardougne's once Plague City is on the server, and the Watchtower's once
 * Watchtower is.
 *
 * UNVERIFIED (TT-6): that the house tablet arrives when the others do. All seven recorded go to a place, and the house's
 * spell takes a tick more than the other spells. A recording of one broken would settle it.
 */
const SMASH = 4069;
const SMASH_SOUND = 965;
const SMASH_SOUND_DELAY = 15;
const ABSORB = 4071;
const ABSORB_GRAPHIC = 678;
const ABSORB_AT = 2;
const ARRIVE_AT = 4;

const TABLETS: [string, Teleports][] = [
    ['rs:varrock_teleport', Teleports.Varrock],
    ['rs:lumbridge_teleport', Teleports.Lumbridge],
    ['rs:falador_teleport', Teleports.Falador],
    ['rs:camelot_teleport', Teleports.Camelot],
    ['rs:ardougne_teleport', Teleports.Ardougne],
    ['rs:watchtower_t_port', Teleports.Watchtower],
    ['rs:teleport_to_house', Teleports.House],
];
const spellOf = new Map(TABLETS.map(([key, spell]) => [findItem(key)!.gameId, spell]));

/**
 * UNVERIFIED (TT-5): 2009scape's line for the Ardougne tablet; the Watchtower's is that sentence with its own quest. A
 * 2006 video of either tablet refused would settle them.
 */
const QUEST_REFUSALS: Partial<Record<Teleports, string>> = {
    [Teleports.Ardougne]: 'You need to complete Plague City to use this tablet.',
    [Teleports.Watchtower]: 'You need to complete Watch Tower to use this tablet.',
};

const isOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

const breakTablet: itemInteractionActionHandler = async ({ player, itemId, itemSlot }) => {
    const spell = spellOf.get(itemId);
    if (spell === undefined || player.delayManager.isDelayed()) {
        return;
    }
    if (teleportBlocked(player) || tooDeepInTheWilderness(player)) {
        return;
    }
    if (teleportQuestLocked(player, spell)) {
        const refusal = QUEST_REFUSALS[spell];
        if (refusal) player.sendMessage(refusal);
        return;
    }
    const landing = spell === Teleports.House ? null : landingOf(spell);
    if (landing && !player.lock.mayStandOn(landing)) {
        player.sendMessage(player.lock.leaveRefusal);
        return;
    }
    if (!landing && !houseOf(player)) {
        player.sendMessage(NO_HOUSE);
        return;
    }
    player.removeItem(itemSlot);
    player.playAnimation(SMASH);
    player.playSound(SMASH_SOUND, 1, SMASH_SOUND_DELAY);
    // Held until they arrive; the steps by world ticks, as the click is handled before its tick's queue runs and a
    // delay counted from it would land a tick early
    const arrived = depart(player);
    player.delayManager.applyDelay(ARRIVE_AT + 1).catch(() => undefined);
    await schedule(ABSORB_AT);
    if (!isOnline(player)) return;
    player.playAnimation(ABSORB);
    player.playGraphics({ id: ABSORB_GRAPHIC, delay: 0, height: 0 });
    await schedule(ARRIVE_AT - ABSORB_AT);
    if (!isOnline(player)) return;
    player.playAnimation(animationIds.reset);
    arrive(player, landing);
    arrived();
};

const arrive = (player: Player, landing: Position | null): void => {
    if (!landing) {
        breakRum(player);
        breakFragile(player);
        arriveHome(player, false);
        return;
    }
    // UNVERIFIED (MG-4): that a tablet lands as its spell does. Three landings are recorded, one in Falador and two on
    // Trollheim, each within two tiles of the middle; more would settle it
    landByTeleport(player, landing);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:teleport_tablets',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            options: 'break',
            itemIds: [...spellOf.keys()],
            handler: breakTablet,
        },
    ],
};

export default plugin;
