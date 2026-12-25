import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { cry } from '@plugins/combat/hit-sounds.plugin';
import { addRandomEvent, eventOver } from './core/events';
import { turnSpot } from './core/spots';
import { type Flight, fliesTo, landingFor } from './core/tools';

/**
 * The big fish, which comes up out of the water, snatches the tool from the player's hands and spits it out a little way off (Zybez,
 * 14 August 2006). It is theirs to fetch, and lies where they can walk to it.
 *
 * UNVERIFIED (MR-49): what is seen and heard, tick by tick. It is Lost City 377's (macro_event_big_fish.rs2), whose sounds are guesses
 * and who could not get the fish to go under as on its film (9z5XLWq4lZU, 19 May 2007). A clearer film would settle it.
 */
const BIG_FISH = 'rs:big_fish';
const IS_THERE_TICKS = 5;
const Seq = { LEAPS: 3, GOES_UNDER: 5, PLAYER_BLOCKS: 424 };
/** waterstrike_travel, flying low from the player, and failedspell_impact where the fish was. */
const SPITS: { graphic: number; flight: Flight } = {
    graphic: 94,
    flight: { from: 0, to: 0, delay: 20, slope: 16, length: -5, offset: 64, step: 10 },
};
const SPLASH = { graphic: 85, height: 94, delay: 30 };
/** Half as long as other things lie, by Lost City. */
const LIES_TICKS = 100;

const snatches = async (player: Player, spot: Npc, tool: number, lands: Position): Promise<void> => {
    const { instance } = player;
    player.playSound('rs:sound/watersplash');
    // The tool is in the player's pack until it is spat out: one who leaves before then has it still
    await player.delayManager.scriptDelay(0);
    spot.playAnimation(Seq.LEAPS);
    player.playAnimation(Seq.PLAYER_BLOCKS);
    cry(player);
    await player.delayManager.scriptDelay(2);
    spot.playAnimation(Seq.GOES_UNDER);
    await player.delayManager.scriptDelay(0);
    player.playSound('rs:sound/waterstrike_hit');
    const cycles = fliesTo(player, lands, SPITS.graphic, SPITS.flight);
    await player.delayManager.scriptDelay(Math.floor(cycles / 30));
    const slot = player.inventory.findIndex(tool);
    if (slot !== -1) {
        player.inventory.remove(slot);
        instance.spawnWorldItem({ itemId: tool, amount: 1 }, lands, { owner: player, expires: LIES_TICKS });
    }
    instance.playGraphic(spot.position.copy(), SPLASH.graphic, SPLASH.height, SPLASH.delay);
};

addRandomEvent({
    key: 'big fish',
    comesOf: ({ work, npc, tool }) => work === 'fishing' && npc !== undefined && tool !== undefined,
    begin: (player, turn) => {
        const { npc: spot, tool } = turn ?? {};
        const lands = landingFor(player);
        if (!spot || !tool || !player.inventory.has(gameId(tool)) || !lands || !turnSpot(spot, BIG_FISH, IS_THERE_TICKS)) {
            return false;
        }
        snatches(player, spot, gameId(tool), lands)
            // They left the world with their tool
            .catch(() => undefined)
            .finally(() => eventOver(player));
        return true;
    },
});

export default { pluginId: 'rs:random_event_big_fish', hooks: [] } satisfies ContentPlugin;
