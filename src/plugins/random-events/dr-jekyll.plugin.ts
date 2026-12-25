import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent } from './core/events';
import { guardianFor } from './core/guardians';
import { calls, heOrShe, losesAFriend, takesItsLeave, tells } from './core/manners';
import { single } from './core/rewards';
import { SMOKE_SOUND } from './core/smoke';
import { type Visit, bringCaller, hasItsAnswer, setsUpon, talkTo, whileThere } from './core/visitors';

/**
 * Dr Jekyll, who wants a herb for the potion that stops his changes, and pays for it with a potion of his; without one he has a small
 * potion to spare. One who ignores him has to do with Mr Hyde. He asks for the best clean herb the player carries, by RuneHQ's table
 * (28 May 2006), which gives a super strength potion for an avantoe and a snapdragon both; the RuneScape wiki's (20 March 2007) has a
 * super attack potion for the avantoe, and it is taken here. Neither unidentified herbs nor a torstol are any use to him.
 *
 * "Excuse me, ..., could you help me?" and what he asks are on film (2nqpZoHUjSc, 24 September 2006; eGLAXnneCsg, 22 August 2006), as
 * are the two answers.
 *
 * UNVERIFIED (MR-74): his words after the answer, which are the OSRS wiki's; what he says while he waits (theirs too), and that he
 * waits 30 seconds; and Mr Hyde's numbers and what he leaves. A film of him ignored would settle most.
 */
const KEY = 'dr jekyll';
const JEKYLL = 'rs:dr_jekyll';
const HYDES = ['rs:mr_hyde', 'rs:mr_hyde:2542', 'rs:mr_hyde:2543', 'rs:mr_hyde:2544', 'rs:mr_hyde:2545', 'rs:mr_hyde:2546'];

/** Best first. */
export const POTIONS = new Map([
    ['rs:dwarf_weed', 'rs:magic_potion_4'],
    ['rs:lantadyme', 'rs:super_defence_4'],
    ['rs:cadantine', 'rs:super_restore_4'],
    ['rs:snapdragon', 'rs:super_strength_4'],
    ['rs:kwuarm', 'rs:super_energy_4'],
    ['rs:avantoe', 'rs:super_attack_4'],
    ['rs:irit_leaf', 'rs:agility_potion_4'],
    ['rs:toadflax', 'rs:defence_potion_4'],
    ['rs:ranarr_weed', 'rs:energy_potion_4'],
    ['rs:harralander', 'rs:restore_potion_4'],
    ['rs:tarromin', 'rs:attack_potion_4'],
    ['rs:marrentill', 'rs:antipoison_4'],
    ['rs:guam_leaf', 'rs:strength_potion_4'],
]);
const WITHOUT_ANY = 'rs:guam_leaf';
const TO_SPARE = 'rs:strength_potion_2';

const EVERY_TICKS = 10;
const LEASH = 5;
const LOOKS_UP_EVERY = 20;

const asks = async (visit: Visit): Promise<void> => {
    const { npc, player } = visit;
    if (visit.asking) {
        return;
    }
    visit.asking = true;
    const best = [...POTIONS.keys()].find(herb => player.inventory.has(gameId(herb)));
    const herb = best ?? WITHOUT_ANY;
    const name = findItem(herb)?.name.toLowerCase() ?? '';
    let isAnswered = false;
    let isGiven = false;
    const answers = (gives: boolean) => execute(() => ([isAnswered, isGiven] = [true, gives]));
    await dialogue(
        [player, { npc, key: 'jekyll' }],
        [
            jekyll => [
                Mood.sad,
                `Thank goodness! I need to make my potion to prevent the change, but I've run out of ${name}. Could you give me some?`,
            ],
            ...(best
                ? [
                      options => [
                          'Here you are',
                          [player => [Mood.happy, 'Here you are.'], answers(true)],
                          'No, I need it',
                          [player => [Mood.neutral, 'No, I need it.'], answers(false)],
                      ],
                  ]
                : [player => [Mood.sad, "I don't have any."], answers(false)]),
        ],
    );
    visit.asking = false;
    if (!isAnswered || visit.over) {
        // He goes on asking
        return;
    }
    hasItsAnswer(visit);
    const hasGiven = isGiven && player.removeFirstItem(gameId(herb)) !== -1;
    giveOrDrop(player, single(hasGiven ? POTIONS.get(herb)! : TO_SPARE));
    whileThere(takesItsLeave(visit));
    await tells(
        player,
        npc,
        Mood.happy,
        hasGiven
            ? 'Thank you so much! Here, take this potion in return.'
            : 'Fair enough. Here, have a spare potion, and thanks for your time.',
    );
};

const turnsToHyde = (visit: Visit): void => {
    const { npc, player } = visit;
    npc.changeType(guardianFor(player.skills.getCombatLevel(), HYDES));
    setsUpon({ leash: LEASH, everyTicks: LOOKS_UP_EVERY, leaves: () => undefined })(visit);
};

const name = ({ displayName }: Player): string => displayName;

addRandomEvent({
    key: KEY,
    general: true,
    begin: player =>
        bringCaller(player, {
            npc: JEKYLL,
            smoke: true,
            greets: ({ npc }) => {
                player.playSound(SMOKE_SOUND.comes);
                npc.say(`Excuse me, ${name(player)}, could you help me?`);
            },
            everyTicks: EVERY_TICKS,
            reminders: [
                calls(who => `Hey, ${name(who)}!`),
                calls(who => `Excuse me, ${name(who)}?`),
                calls(who => `Can you hear me, ${name(who)}?`),
                calls(who => `I just need a herb, ${name(who)}!`),
            ],
            ignored: turnsToHyde,
            loses: losesAFriend,
        }),
});

export default {
    pluginId: 'rs:random_event_dr_jekyll',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: JEKYLL,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkTo({
                asks: true,
                toItsOwn: asks,
                again: ({ npc, player }) => tells(player, npc, Mood.neutral, 'Excuse me, I must be off now.'),
                toOthers: (player, npc, whose) =>
                    tells(
                        player,
                        npc,
                        Mood.sad,
                        whose
                            ? `Sorry, I'm trying to get a herb from ${name(whose)}, but ${heOrShe(whose)} seems to be ignoring me.`
                            : "I'll be off now.",
                    ),
            }),
        },
    ],
} satisfies ContentPlugin;
