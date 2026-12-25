import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { streamOf } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';

/**
 * A player who takes damage cries out (LC 377 player/scripts/damage.rs2, `~human_hit_sound`): a man one of
 * `human_hit2`, `human_hit3`, `human_hit4`, a woman `female_hit` or `female_hit2`, at random, twenty client cycles on;
 * nothing for a hit of nothing. The ids are ours by the sounds' bytes (data/config/registry/sound-names.json), not LC's
 * numbers. Whether a blocked hit played its own sound in 2006 is a needs-source row (plans/server/review/combat-hits.md
 * HQ-14).
 *
 * UNVERIFIED (CB-14): which cries, and that a blocked hit has none, are Lost City 377's. A 2005-07 video with sound
 * would settle them.
 */
const MALE = ['rs:sound/human_hit2', 'rs:sound/human_hit3', 'rs:sound/human_hit4'];
const FEMALE = ['rs:sound/female_hit', 'rs:sound/female_hit2'];
const HIT_SOUND_DELAY = 20;
// A stream of its own: which cry plays is cosmetic, and drawing it from the world's rolls would shift every fight after
const pick = streamOf('player-hit-sounds');

/** The player cries out, whatever hurt them. */
export const cry = (player: Player): void => {
    const sounds = player.appearance.gender === 1 ? FEMALE : MALE;
    player.playSound(sounds[Math.floor(pick() * sounds.length)], 1, HIT_SOUND_DELAY);
};

const cryOut: combatHitActionHandler = ({ hit, target }) => {
    if (isPlayer(target) && hit.damage > 0) {
        cry(target);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:hit_sounds',
    hooks: [{ type: 'combat_hit', targets: 'player', handler: cryOut }],
};

export default plugin;
