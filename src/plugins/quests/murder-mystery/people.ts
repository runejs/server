import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Poison, SUSPECTS, type Suspect, THREAD, hasFoundThread, isDone, isMurderer, isUnderWay, learnsOfPoison, poisonOf } from './case';
import { FAMILY } from './family-words';
import { SERVANTS } from './servant-words';

/**
 * Lord Sinclair's children and servants: anna.rs2 to stanford.rs2, who are asked the same things in the same way, and more the more one has found out.
 *
 * UNVERIFIED (MT-89): the faces; and that the thread is spoken of once it has been found, though it be lost again.
 */
const knowsOfSale = (player: Player): boolean => poisonOf(player) >= Poison.sold;

const shownThread = (player: Player, suspect: Suspect): DialogueTree => {
    const { shownThread, ofOwnThread, ofOtherThread } = FAMILY[suspect];
    return [...shownThread, ...(player.inventory.has(THREAD[SUSPECTS[suspect].thread]) ? ofOwnThread : ofOtherThread)];
};

/** The lie is told at its end, to whoever has asked the salesman before. */
const boughtPoison = (player: Player, suspect: Suspect): DialogueTree => [
    ...FAMILY[suspect].boughtPoison,
    ...(isMurderer(player, suspect) ? [execute(() => learnsOfPoison(player, Poison.liedAbout))] : []),
];

const askedInFamily = (player: Player, suspect: Suspect): DialogueTree => {
    const { greets, suspects, wasWhere } = FAMILY[suspect];
    return [
        ...greets,
        options => [
            'Who do you think is responsible?',
            suspects,
            'Where were you when the murder happened?',
            wasWhere,
            ...(hasFoundThread(player) ? ['Do you recognise this thread?', shownThread(player, suspect)] : []),
            ...(knowsOfSale(player) ? [`Why'd you buy poison the other day?`, boughtPoison(player, suspect)] : []),
        ],
    ];
};

export const SUSPECT_KEYS = (Object.keys(SUSPECTS) as Suspect[]).map(suspect => `rs:${suspect}`);

export const talkToSuspect = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const suspect = npc.key.replace('rs:', '') as Suspect;
    if (isUnderWay(player)) {
        await dialogue([player, { npc, key: 'suspect' }], askedInFamily(player, suspect));
    } else if (isDone(player)) {
        await dialogue([player, { npc, key: 'suspect' }], [suspect => [Mood.neutral, `Apparently you aren't as stupid as you look.`]]);
    } else {
        player.sendMessage(`${SUSPECTS[suspect].their === 'his' ? 'He' : 'She'} is ignoring you.`);
    }
};

/** What a servant says to who has not been asked to help; Mary says nothing. */
const TO_STRANGERS: Record<string, DialogueTree> = {
    'rs:donovan_the_family_handyman': [servant => [Mood.neutral, `I have no interest in talking to gawkers.`]],
    'rs:hobbes': [servant => [Mood.angry, `This is private property! Please leave!`]],
    'rs:louisa': [servant => [Mood.neutral, `I'm far too upset to talk to random people right now.`]],
    'rs:pierre': [servant => [Mood.neutral, `The guards told me not to talk to anyone.`]],
    'rs:stanford': [servant => [Mood.angry, `Have you no shame? We are all grieving at the moment.`]],
};

const askedOfServant = (player: Player, { greets, suspects, wasWhere, heard, knowsOfPoison }: (typeof SERVANTS)[string]): DialogueTree => [
    ...greets,
    options => [
        'Who do you think is responsible?',
        suspects,
        'Where were you at the time of the murder?',
        wasWhere,
        'Did you hear any suspicious noises at all?',
        heard,
        ...(knowsOfSale(player) ? ['Do you know why so much poison was bought recently?', knowsOfPoison] : []),
    ],
];

export const talkToServant = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const says = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'servant' }], tree);
    if (isUnderWay(player)) {
        await says(askedOfServant(player, SERVANTS[npc.key]));
    } else if (isDone(player)) {
        await says([servant => [Mood.happy, `Thank you for all your help in solving the murder.`]]);
    } else if (TO_STRANGERS[npc.key]) {
        await says(TO_STRANGERS[npc.key]);
    } else {
        player.sendMessage('She is ignoring you.');
    }
};
export const SERVANT_KEYS = Object.keys(SERVANTS);
