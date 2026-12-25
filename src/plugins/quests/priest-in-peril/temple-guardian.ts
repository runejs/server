import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import { gameId } from '@engine/config/item-keys';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import type { AttackRule } from '@plugins/combat/core/attack-rules';
import { GOLDEN_KEY, Stage, TEMPLE_GUARDIAN, setStage, stageOf } from './stages';

/**
 * The dog that guards the mausoleum, and the monk with the golden key: Lost City 377's temple_guardian.rs2 and evil_monks.rs2. He
 * may be fought only while the voices behind the temple's doors want him dead, and never with magic: "impervious to magic" (tip.it,
 * 4 July 2006), "He is immune to magic attacks" (12 October 2006).
 */

/** How long a monster's drop lies: ^lootdrop_duration. */
const LOOT_TICKS = 200;

export const guardianAttackRule: AttackRule = (player, target, means) => {
    if (!isNpc(target) || target.key !== TEMPLE_GUARDIAN) {
        return undefined;
    }
    const stage = stageOf(player);
    if (stage > Stage.killedDog) {
        return "I'd better not make the King mad at me again!";
    }
    if (stage !== Stage.agreedToKillDog) {
        return 'You have no reason to attack a helpless dog!';
    }
    // UNVERIFIED (CQ-70): the words, which are OSRS's alone, and that the spell is not cast at all. A film of him struck by magic
    // would settle both.
    return means === 'magic' ? 'Your spells do not seem to affect it.' : undefined;
};

export const guardianDied: npcDeathActionHandler = ({ killer }) => {
    if (killer && isPlayer(killer) && stageOf(killer) === Stage.agreedToKillDog) {
        setStage(killer, Stage.killedDog);
    }
};

/**
 * UNVERIFIED (CQ-71): that he drops the key every time, whatever the player's stage: Lost City's. tip.it and RuneWeb (June 2007) say
 * only that the hooded monk of level 30 has it. A guide or a film with a kill that gives none would settle it.
 */
export const keyMonkDied: npcDeathActionHandler = ({ npc, killer }) => {
    if (killer && isPlayer(killer)) {
        npc.instance.spawnWorldItem({ itemId: gameId(GOLDEN_KEY), amount: 1 }, npc.position.clone(), {
            owner: killer,
            expires: LOOT_TICKS,
        });
    }
};
