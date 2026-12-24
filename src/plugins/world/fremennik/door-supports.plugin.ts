import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { isNpc } from '@engine/world/actor/util';
import type { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { setPhase } from '@plugins/combat/core/boss';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { combatStateOf, forgetAttackers, setHitpoints } from '@plugins/combat/core/combat-state';
import { mayAttackNpc } from '@plugins/combat/core/npc-rules';
import { playerStrategy } from '@plugins/combat/core/strategies/player';

/**
 * The three doors, each propped up from within, round the room with the iron ladder under Waterbirth Island. Any blow at a support
 * brings its door down, but not from the path that leads to it: one of another path has to strike it, with an arrow or a spell, or
 * one rune thrownaxe that springs from door to door (Jagex's article 2595). From inside anybody strikes them all.
 *
 * Recorded in OSRS, 13 blows: each lands, and does 1. The door falls as the first lands and lies there three ticks later, and is up
 * again 49 ticks after that.
 */
interface Support {
    /** Falling, and lying there. */
    falling: string;
    fallen: string;
    isInFront: (position: Position) => boolean;
}

/** The middle path's end: the other two come no further west than its last tile this near the doors. */
const onMiddlePath = ({ x, y }: Position): boolean => x < 2543 && y >= 10137 && y <= 10154;

const SUPPORTS: Record<string, Support> = {
    'rs:door_support': {
        falling: 'rs:door',
        fallen: 'rs:door:2442',
        isInFront: position => position.y < 10141 && !onMiddlePath(position),
    },
    'rs:door_support:2443': { falling: 'rs:door:2444', fallen: 'rs:door:2445', isInFront: onMiddlePath },
    'rs:door_support:2446': {
        falling: 'rs:door:2447',
        fallen: 'rs:door:2448',
        isInFront: position => position.y > 10145 && !onMiddlePath(position),
    },
};
const STANDING = Object.keys(SUPPORTS);
const DOWN = Object.values(SUPPORTS).flatMap(({ falling, fallen }) => [falling, fallen]);

/** What keeps anybody from walking through while the door is up, on its own tile. */
const BLOCKING_OBJECT = { objectId: 8967, type: 10, orientation: 0 };
const FALLS = 1071;
const FALLING_TICKS = 3;
const LIES_TICKS = 49;

/** On film, 30 December 2006 (YouTube, zitGNbm3N84, at 1:09). */
const PROPPED = 'This door is propped securely shut from this side...';

const isBehindItsDoor = (position: Position, npc: Npc): boolean => !!SUPPORTS[npc.key]?.isInFront(position);

const destroy: npcInteractionActionHandler = ({ player, npc }) => {
    if (isBehindItsDoor(player.position, npc)) {
        player.sendMessage(PROPPED);
    } else if (mayAttackNpc(player, npc)) {
        startCombat(player, npc, playerStrategy(player));
    }
};

// Of the ways to strike one without its option, only a spell is aimed: an axe that springs on takes any of them
setAttackRule('waterbirth_door_supports', (player, target, means) =>
    means === 'magic' && isNpc(target) && isBehindItsDoor(player.position, target) ? PROPPED : undefined,
);

const everyBlowLands: combatModifierActionHandler = action => {
    if (!isNpc(action.defender) || !SUPPORTS[action.defender.key]) {
        return;
    }
    if (action.stage === 'accuracy') {
        action.throughDefence = true;
    } else {
        // Enough for its one hitpoint, whatever is rolled
        action.bonuses.push(1);
    }
};

const endFightsWith = (npc: Npc): void => {
    for (const attacker of combatStateOf(npc).attackers.keys()) {
        const theirs = combatStateOf(attacker);
        if (theirs.target === npc) {
            theirs.target = null;
        }
    }
    forgetAttackers(npc);
};

const fall = async (npc: Npc, { falling, fallen }: Support): Promise<void> => {
    const standing = npc.key;
    const { instance } = npc;
    const { x, y, level } = npc.position;
    setPhase(npc, falling);
    activeWorld.playLocationSound(npc.position, instance.instanceId, FALLS);
    await schedule(FALLING_TICKS);
    setPhase(npc, fallen);
    await instance.hideGameObjectTemporarily({ ...BLOCKING_OBJECT, x, y, level }, LIES_TICKS);
    setPhase(npc, standing);
};

const struck: npcDefeatActionHandler = ({ npc, spare }) => {
    spare();
    setHitpoints(npc, 1);
    endFightsWith(npc);
    const support = SUPPORTS[npc.key];
    if (support) {
        void fall(npc, support);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:waterbirth_door_supports',
    hooks: [
        { type: 'npc_interaction', npcs: STANDING, options: 'destroy', walkTo: false, handler: destroy },
        { type: 'combat_modifier', stages: ['accuracy', 'damage'], handler: everyBlowLands },
        // Those that are down too: a second blow may be on its way
        { type: 'npc_defeat', npcs: [...STANDING, ...DOWN], handler: struck },
    ],
};

export default plugin;
