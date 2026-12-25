import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { COINS, CRATE_PAY, CRATE_SIZE, CrateRum, Employer, type HuntState, employ, stateOf, updateState, worksFor } from './stages';

/**
 * Luthas, who runs the banana plantation on Karamja: 2004scape's luthas.rs2 (a clue scroll is the treasure trails'), with
 * the line the quest's rework of May 2006 gave him. He
 * gives the job of filling his export crate, and pays 30 coins for it full; the crate, and any rum hidden in it,
 * goes off to Wydin's store.
 */

type Label = 'employment' | 'annoyingCustoms' | 'whatToDo' | 'crateNotFull' | 'whereDelivered' | 'another' | 'thanks';

const EMPLOYMENT = 'Could you offer me employment on your plantation?';
const ANNOYING_CUSTOMS = `That customs officer is annoying isn't she?`;
const WHERE_DELIVERED = 'So where are these bananas going to be delivered to?';

/** p_delay(3) between the payment and the menu after it. */
const AFTER_PAYMENT = 3;

/** The crate paid for: the job done, the crate emptied, and rum hidden in it shipped with it. */
export const paidFor = (state: HuntState): Partial<HuntState> => ({
    employed: state.employed & ~Employer.plantation,
    crateBananas: 0,
    crateRum: state.crateRum === CrateRum.inCrate ? CrateRum.shipped : state.crateRum,
});

const parts = (player: Player): Parts<Label> => ({
    employment: (): DialogueTree => [
        player => [Mood.quiz, EMPLOYMENT],
        luthas => [Mood.happy, `Yes, I can sort something out. There's a crate ready to be loaded onto the ship.`],
        // UNVERIFIED (CQ-31): in a video of 15 May 2007 (SInMQzx1K1I, 1:43) and OSRS, not in 2004scape. See redbeard-frank.ts.
        luthas => [
            Mood.neutral,
            `You wouldn't believe the demand for bananas from Wydin's shop over in Port Sarim. I think this is the third crate I've shipped him this month..`,
        ],
        luthas => [Mood.happy, `If you could fill it up with bananas, I'll pay you 30 gold.`],
        execute(() => employ(player, Employer.plantation)),
    ],
    annoyingCustoms: (): DialogueTree => [
        player => [Mood.shifty, ANNOYING_CUSTOMS],
        luthas => [Mood.neutral, `Well I know her pretty well. She doesn't cause me any trouble any more.`],
        luthas => [Mood.neutral, `She doesn't even search my export crates any more. She knows they only contain bananas.`],
        // UNVERIFIED (CQ-96): Gk55SKrpRGE (25 February 2013), 3:47 to 3:50; Lost City 377 ends before it. UNVERIFIED (CQ-98): the
        // player's face, as at the question before; under that fringe the film does not tell which it is
        player => [Mood.shifty, `Really? How interesting. Whereabouts do you send those to?`],
        luthas => [
            Mood.neutral,
            `There is a little shop over in Port Sarim that buys them up by the crate. I believe it is run by a man called Wydin.`,
        ],
    ],
    whatToDo: (): DialogueTree => [
        player => [Mood.quiz, `What did I have to do again?`],
        luthas => [
            Mood.happy,
            `There's a crate ready to be loaded onto the ship. If you could fill it up with bananas, I'll pay you 30 gold.`,
        ],
    ],
    crateNotFull: (): DialogueTree => [
        player => [Mood.sad, `No, the crate isn't full yet...`],
        luthas => [Mood.angry, `Well come back when it is.`],
    ],
    whereDelivered: (): DialogueTree => [
        player => [Mood.quiz, WHERE_DELIVERED],
        luthas => [Mood.neutral, `I sell them to Wydin who runs a grocery store in Port Sarim.`],
    ],
    another: (): DialogueTree => [
        player => [Mood.quiz, `Will you pay me for another crate full?`],
        luthas => [Mood.happy, `Yes certainly.`],
        luthas => [
            Mood.neutral,
            `If you go outside you should see the old crate has been loaded on to the ship, and there is another empty crate in its place.`,
        ],
        execute(() => employ(player, Employer.plantation)),
    ],
    thanks: (): DialogueTree => [player => [Mood.happy, `Thank you, I'll be on my way.`]],
});

const menu = (goTo: GoTo<Label>, ...choices: [string, Label][]): DialogueTree => [
    options => choices.flatMap(([text, label]) => [text, [goTo(label)]]),
];

export const talkToLuthas: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'luthas' }];
    const state = stateOf(player);
    if (!worksFor(state, Employer.plantation)) {
        await converse(
            participants,
            {
                ...parts(player),
                start: (goTo: GoTo<Label | 'start'>) => [
                    luthas => [Mood.happy, `Hello I'm Luthas, I run the banana plantation here.`],
                    ...menu(goTo, [EMPLOYMENT, 'employment'], [ANNOYING_CUSTOMS, 'annoyingCustoms']),
                ],
            },
            'start',
        );
        return;
    }
    if (state.crateBananas >= CRATE_SIZE) {
        const paid = await dialogue(participants, [
            player => [Mood.happy, `I've filled a crate with bananas.`],
            luthas => [Mood.happy, `Well done, here's your payment.`],
        ]);
        if (!paid) {
            return;
        }
        player.interfaceState.closeAllSlots();
        player.sendMessage('Luthas hands you 30 coins.');
        giveOrDrop(player, { itemId: gameId(COINS), amount: CRATE_PAY });
        updateState(player, paidFor(stateOf(player)));
        if (!(await waitsThere(player, AFTER_PAYMENT))) {
            return;
        }
        await converse(
            participants,
            {
                ...parts(player),
                start: (goTo: GoTo<Label | 'start'>) =>
                    menu(
                        goTo,
                        ['Will you pay me for another crate full?', 'another'],
                        [`Thank you, I'll be on my way`, 'thanks'],
                        [WHERE_DELIVERED, 'whereDelivered'],
                        [ANNOYING_CUSTOMS, 'annoyingCustoms'],
                    ),
            },
            'start',
        );
        return;
    }
    await converse(
        participants,
        {
            ...parts(player),
            start: (goTo: GoTo<Label | 'start'>) => [
                luthas => [Mood.quiz, `Have you completed your task yet?`],
                ...menu(
                    goTo,
                    ['What did I have to do again?', 'whatToDo'],
                    [`No, the crate isn't full yet.`, 'crateNotFull'],
                    [WHERE_DELIVERED, 'whereDelivered'],
                    [ANNOYING_CUSTOMS, 'annoyingCustoms'],
                ),
            ],
        },
        'start',
    );
};
