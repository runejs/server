import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { BLASTS, Piece, Stage, stageOf, stateOf, update } from './stages';

/**
 * Chronozon, the blood demon under the Obelisk of Air: no blow kills him before each of the four blasts has hit him. crest_chronozon.rs2, and
 * the chatbox of a film of 30 December 2006 (AKFPNpw2ROQ, 1:16 and 1:21).
 */
export const CHRONOZON = 'rs:chronozon';
const PIECE_LIES_TICKS = 200;

const BY_SPELL = new Map(BLASTS.map(blast => [`rs:${blast}_blast`, blast]));

const hasAllBlasts = (player: Player): boolean => stateOf(player).blasts.length === BLASTS.length;

/**
 * Said again for a spell that has hit him before (the film, 1:16, by Lost City).
 */
// A blast has to hurt: "The spells have to do damage!" (tip.it, 7 August 2006), "You have to actually hit Chronozon with" each (RuneScape wiki, 5 December
// 2006). Lost City counts one that hits for nothing.
export const chronozonIsHit: combatHitActionHandler = ({ hit, source, target }) => {
    const blast = hit.spell && BY_SPELL.get(hit.spell);
    if (!blast || hit.damage === 0 || !isNpc(target) || target.key !== CHRONOZON || !source || !isPlayer(source)) {
        return;
    }
    const { blasts } = stateOf(source);
    if (!blasts.includes(blast)) {
        update(source, { blasts: [...blasts, blast] });
    }
    source.sendMessage('Chronozon weakens...');
};

/** Asked of whoever strikes the last blow. Johnathon's piece is for whoever he has told of it, and lies there as he begins to fall. */
export const chronozonIsBeaten: npcDefeatActionHandler = ({ npc, killer, spare }) => {
    const player = killer && isPlayer(killer) ? killer : null;
    if (player && hasAllBlasts(player)) {
        if (stageOf(player) === Stage.curedJohnathon) {
            player.instance.spawnWorldItem({ itemId: gameId(Piece.johnathon), amount: 1 }, npc.position.copy(), {
                owner: player,
                expires: PIECE_LIES_TICKS,
            });
        }
        return;
    }
    spare();
    setHitpoints(npc, maxHitpointsOf(npc));
    player?.sendMessage('Chronozon regenerates...');
};
