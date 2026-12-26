import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { CacheRef } from '@engine/config/cache-refs';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { streamOf } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { blockSoundsOf } from './block-sounds';

// UNVERIFIED (MT-64), heard in no recording and on no film: female_hit2 by Lost City 377 alone.
/**
 * A player who takes damage cries out (LC 377 player/scripts/damage.rs2, `~human_hit_sound`): a man one of
 * `human_hit2`, `human_hit3`, `human_hit4`, a woman `female_hit` or `female_hit2`, at random, twenty client cycles on.
 * The ids are ours by the sounds' bytes (data/config/registry/sound-names.json), not LC's numbers.
 *
 * A blow that takes nothing, shot or prayed away too, is heard on the shield or the armour instead, as late (block-sounds.ts, whose
 * data has the film of 30 September 2006 that shows it; Lost City 289 has it as `combat_defend_sound`). Each blow of a tick has its
 * own. OSRS, 21,600 recorded: nobody but the one struck hears it, and there is none for poison, nor for a spell that splashes, which
 * has its own. One that nobody strikes is heard as well: the Haunted Mine's carts, cranes and pickaxes, 16 of 16 (OSRS 1768, 1846).
 *
 * UNVERIFIED (CB-14): which cries are Lost City 377's. Films of 2013 and OSRS have human_hit_1 to _4; one of 2005-07 with the
 * game's sound would settle it.
 */
const MALE = ['rs:sound/human_hit2', 'rs:sound/human_hit3', 'rs:sound/human_hit4'];
const FEMALE = ['rs:sound/female_hit', 'rs:sound/female_hit2'];
const HIT_SOUND_DELAY = 20;
// Streams of their own: which one plays is cosmetic, and drawing it from the world's rolls would shift every fight after
const pickCry = streamOf('player-hit-sounds');
const pickBlock = streamOf('player-block-sounds');

const hears = (player: Player, sounds: CacheRef[], pick: () => number): void => {
    if (sounds.length) {
        player.playSound(sounds[Math.floor(pick() * sounds.length)], 1, HIT_SOUND_DELAY);
    }
};

/** The player cries out, for what hurts them without a blow of a fight. */
export const cry = (player: Player): void => hears(player, player.appearance.gender === 1 ? FEMALE : MALE, pickCry);

const struck: combatHitActionHandler = ({ hit, source, target }) => {
    if (!isPlayer(target)) {
        return;
    }
    if (hit.damage > 0) {
        cry(target);
    } else if ((source || hit.unowned) && !hit.recoil && !hit.unseen) {
        hears(target, blockSoundsOf(target), pickBlock);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:hit_sounds',
    hooks: [{ type: 'combat_hit', targets: 'player', handler: struck }],
};

export default plugin;
