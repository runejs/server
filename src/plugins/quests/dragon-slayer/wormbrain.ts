import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import type { AttackRule } from '@plugins/combat/core/attack-rules';
import { type GoTo, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import {
    LOOT_TICKS,
    WORMBRAIN,
    WORMBRAINS_MAP_PART,
    WORMBRAIN_PRICE,
    carries,
    dragonquest,
    gettingMapParts,
    giveOrDrop,
    stateOf,
} from './stages';

/**
 * Wormbrain, the goblin thief in Port Sarim's jail: Lost City 377's wormbrain.rs2 and its npc_combat check. He sells the
 * piece of the map he stole for 10,000 coins, or drops it when killed; he cannot be attacked by a player who has no
 * reason to (not looking for the pieces, not told of the goblin by Oziach, or holding his piece already).
 */

// His talk is OSRS's (recording 323, t4667 to 4672), and all of it on film, recorded or in a later game's transcript; with the goblin's own faces: Old
// School's human ones are for a head it has made anew, and ours is still the goblin of 2006. The 10,000 coins are in every guide of 2005 and 2006.
type Label = 'inFor' | 'zoo' | 'map' | 'forgetIt' | 'kill' | 'pay' | 'acceptPay' | 'story' | 'start';

/** The menu that offers his piece: looking for the pieces, told of the goblin, and without his piece. */
export const wantsHisPiece = (player: Player): boolean =>
    gettingMapParts(dragonquest(player)) && stateOf(player).knowsAboutGoblin && !carries(player, WORMBRAINS_MAP_PART);

const parts = (player: Player) => ({
    start: (goTo: GoTo<Label>): DialogueTree => [
        options => [
            ...(wantsHisPiece(player) ? [`I believe you've got a piece of map that I need.`, [goTo('map')]] : []),
            `What are you in for?`,
            [goTo('inFor')],
            `Sorry, thought this was a zoo.`,
            [goTo('zoo')],
        ],
    ],
    inFor: (): DialogueTree => [
        player => [Mood.quiz, `What are you in for?`],
        wormbrain => [Mood.goblin, `Me not sure. Me pick some stuff up and take it away.`],
        player => [Mood.neutral, `Well, did the stuff belong to you?`],
        wormbrain => [Mood.goblin, `Umm...no.`],
        player => [Mood.neutral, `Well, that would be why then.`],
        wormbrain => [Mood.goblin, `Oh, right.`],
    ],
    zoo: (): DialogueTree => [player => [Mood.neutral, `Sorry, thought this was a zoo.`]],
    map: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `I believe you've got a piece of map that I need.`],
        wormbrain => [Mood.goblin, `So? Why should I be giving it to you? What you do for Wormbrain?`],
        options => [
            `I'm not going to do anything for you. Forget it.`,
            [goTo('forgetIt')],
            `I'll let you live. I could just kill you.`,
            [goTo('kill')],
            `I suppose I could pay you for the map piece...`,
            [goTo('pay')],
            `Where did you get the map piece from?`,
            [goTo('story')],
        ],
    ],
    forgetIt: (): DialogueTree => [
        player => [Mood.neutral, `I'm not going to do anything for you. Forget it.`],
        wormbrain => [Mood.goblin, `Be dat way then.`],
    ],
    kill: (): DialogueTree => [
        player => [Mood.angry, `I'll let you live. I could just kill you.`],
        wormbrain => [Mood.goblin, `Ha! Me in here and you out dere. You not get map piece.`],
    ],
    pay: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.shifty, `I suppose I could pay you for the map piece. Say, 500 coins?`],
        wormbrain => [Mood.goblin, `Me not stoopid, it worth at least 10,000 coins!`],
        options => [`You must be joking! Forget it.`, [goTo('forgetIt')], `Alright then, 10,000 it is.`, [goTo('acceptPay')]],
    ],
    acceptPay: (): DialogueTree => [
        player => [Mood.neutral, `Alright then, 10,000 coins it is.`],
        ...(coinsHeld(player) < WORMBRAIN_PRICE
            ? [player => [Mood.sad, `Oops, I don't have enough on me.`], wormbrain => [Mood.goblin, `Comes back when you has enough.`]]
            : [
                  execute(() => {
                      payCoins(player, WORMBRAIN_PRICE);
                      giveOrDrop(player, WORMBRAINS_MAP_PART);
                  }),
                  text => `You buy the map piece from Wormbrain.`,
                  wormbrain => [Mood.goblin, `Fank you very much! Now me can bribe da guards, hehehe.`],
              ]),
    ],
    story: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `Where did you get the map piece from?`],
        wormbrain => [Mood.goblin, `We rob house of stupid wizard. She very old, not put up much fight at all. Hahaha!`],
        player => [Mood.angry, `Uh... Hahaha.`],
        wormbrain => [Mood.goblin, `Her house full of pictures of a city on island and old pictures of people. Me not recognise island.`],
        wormbrain => [Mood.goblin, `Me find map piece. Me not know what it is, but it in locked box so me figure it important.`],
        wormbrain => [
            Mood.goblin,
            `But, by the time me get box open, other goblins gone. Then me not run fast enough and guards catch me.`,
        ],
        wormbrain => [Mood.goblin, `But now you want map piece so must be special! What you do for me to get it?`],
        options => [
            `I'm not going to do anything for you. Forget it.`,
            [goTo('forgetIt')],
            `I'll let you live. I could just kill you.`,
            [goTo('kill')],
            `I suppose I could pay you for the map piece...`,
            [goTo('pay')],
        ],
    ],
});

export const talkToWormbrain: npcInteractionActionHandler = async ({ player, npc }) => {
    await converse([player, { npc, key: 'wormbrain' }], parts(player), 'start');
};

/** npc_is_attackable's word for him: a player with no reason to fight him is told so (Lost City 377's one line). */
export const wormbrainAttackRule: AttackRule = (player, target) =>
    isNpc(target) && target.key === WORMBRAIN && !wantsHisPiece(player)
        ? 'The goblin is already in prison. You have no reason to attack him.'
        : undefined;

/** Killed, he drops his piece of the map for his killer, besides what his drop table gives. */
export const wormbrainDied: npcDeathActionHandler = ({ npc, killer }) => {
    if (!killer || !isPlayer(killer)) {
        return;
    }
    npc.instance.spawnWorldItem({ itemId: gameId(WORMBRAINS_MAP_PART), amount: 1 }, npc.position.clone(), {
        owner: killer,
        expires: LOOT_TICKS,
    });
};
