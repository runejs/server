import { PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { attackAnimationFor, selectedStyle } from '@plugins/combat/core/attack-styles';
import { isAutocasting } from '@plugins/combat/core/autocast';
import { isDying } from '@plugins/combat/core/combat-state';
import { setMeekRule } from '@plugins/combat/core/meek';
import { mayAttackNpc } from '@plugins/combat/core/npc-rules';
import { callOffRetreat, retreat } from '@plugins/combat/core/retreat';
import { swingSoundOf } from '@plugins/combat/core/sounds';
import { playerStrategy } from '@plugins/combat/core/strategies/player';
import { attackRangeOf } from '@plugins/combat/core/weapons';
import { isUnderWay } from './stages';

/**
 * The monkeys of the jungle while the quest runs: struck at by hand they dodge, call something and make off; an arrow, a spell or a halberd's
 * reach kills them, and they do not strike back. Lost City 289's monkey.rs2.
 *
 * UNVERIFIED (CQ-109 f): all of it, by Lost City alone, whose three ticks are marked as a guess. A film of the quest would settle it.
 */
export const MONKEY = 'rs:monkey';
const RUNS_TICKS = 3;
const CRY = { sound: 'rs:sound/monkey_death', tiles: 8 } as const;
const CALLS = [
    'Ook! Ook! Oook!',
    "Can't hit! Can't hit!",
    'Ook! Ah Ah Ah! Ook!',
    'Ook! Ook! Ah Ah AH!',
    "I won't say!",
    'Joooogre bones! Ook!',
    'Ook! Ah Ah Ah!',
    'Ah Ah Ah! Ook! Ook!',
    'Ah Ah Ah! Ook!',
    'Ook! Ook! Oook!',
];

/** Whether this blow would be one by hand, from beside it. */
const isByHand = (player: Player): boolean =>
    !isAutocasting(player) && playerStrategy(player).means === 'melee' && attackRangeOf(player) === 1;

const dodges = (player: Player, npc: Npc): boolean => npc.key === MONKEY && isUnderWay(player) && isByHand(player);

setAttackRule('tai_bwo_wannai_trio', (player, target, means) =>
    means !== 'magic' && isNpc(target) && dodges(player, target) ? '' : undefined,
);
setMeekRule('tai_bwo_wannai_trio', (npc, by) => npc.key === MONKEY && isPlayer(by) && isUnderWay(by));

const strikesAtNothing = async (player: Player, monkey: Npc): Promise<void> => {
    if (isDying(monkey) || !mayAttackNpc(player, monkey)) {
        return;
    }
    const { style } = selectedStyle(player);
    player.sendMessage("The monkey deftly avoids your melee attack! You aren't going to score a hit in");
    player.sendMessage('hand-to-hand combat.');
    player.playAnimation(attackAnimationFor(player, style));
    const swing = swingSoundOf(player, style);
    if (swing !== undefined) {
        player.playSound(swing);
    }
    void retreat(monkey, player);
    await activeWorld.ticks(RUNS_TICKS);
    callOffRetreat(monkey);
    if (!monkey.exists || isDying(monkey)) {
        return;
    }
    monkey.resumeWandering();
    activeWorld.playLocationSound(monkey.position, monkey.instance.instanceId, CRY.sound, 1, CRY.tiles, CRY.tiles);
    monkey.say(CALLS[randomBetween(0, CALLS.length - 1)]);
};

/**
 * Asked before the attack itself, which the rule above refuses without a word: the player goes up to it all the same. Any other attack is
 * passed on: of the hooks for a click on somebody only the first answers.
 */
export const strikeAtMonkey: npcInteractionActionHandler = ({ player, npc }) => {
    if (!dodges(player, npc)) {
        return PASS;
    }
    const { reach, approach } = playerStrategy(player);
    player.interact({
        target: { kind: 'actor', actor: npc },
        arriveDelay: false,
        reach: actor => reach(actor, npc),
        approach: actor => approach?.(actor, npc) ?? [],
        run: () => strikesAtNothing(player, npc),
    });
};
