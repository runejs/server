import { gameId } from '@engine/config/item-keys';
import { PlayerQuest } from '@engine/config/quest-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Stage as Ali, QUEST_ID as PRINCE_ALI } from '@plugins/quests/prince-ali-rescue/stages';
import { QUEST_ID as ROMEO_AND_JULIET, Stage as Romeo } from '@plugins/quests/romeo-and-juliet/stages';
import { QUEST_ID as VAMPIRE_SLAYER, Stage as Vampire } from '@plugins/quests/vampire-slayer/stages';
import { QUEST_ID as IMP_CATCHER, talkToGrayzag } from './imp-catcher/imp-catcher.plugin';
import { talkToLeela } from './prince-ali-rescue/leela';
import { talkToApothecary } from './romeo-and-juliet/apothecary';
import { talkToFatherLawrence } from './romeo-and-juliet/father-lawrence';
import { talkToJuliet } from './romeo-and-juliet/juliet';
import { talkToDraul, talkToPhillipa } from './romeo-and-juliet/juliets-house';
import { talkToAereck } from './the-restless-ghost/aereck';
import { QUEST_ID as RESTLESS_GHOST } from './the-restless-ghost/stages';
import { talkToHarlow } from './vampire-slayer/harlow';

/**
 * What a quest's people say first at a stage of it, as Lost City 377's branches and the OSRS transcripts have it: true words at the wrong stage
 * are not seen by a check of the words.
 */

/** What is said up to the first menu, by whom, and the menu. */
let heard: string[] = [];

const isAction = (step: unknown): boolean => typeof step === 'object' && step !== null;

const hear = (tree: unknown[]): boolean => {
    for (const step of tree.filter(step => !isAction(step))) {
        const speaker = String(step)
            .split('=>')[0]
            .replace(/[()\s]/g, '')
            // A menu one can come back to has its tag as a second parameter
            .split(',')[0];
        const said = (step as (speaker: string) => unknown[] | string)(speaker);
        if (speaker === 'options') {
            heard.push(`menu: ${(said as unknown[]).filter((_, index) => index % 2 === 0).join(' / ')}`);
            return false;
        }
        heard.push(`${speaker}: ${[said].flat().at(-1)}`);
    }
    return true;
};

jest.mock('@engine/world/actor/dialogue', () => ({
    ...jest.requireActual('@engine/world/actor/dialogue'),
    dialogue: async (_participants: unknown, tree: unknown[]) => hear(tree),
}));

type Talk = (action: Parameters<typeof talkToDraul>[0]) => unknown;

const holder = (keys: string[]) => {
    const held = new Set(keys.map(key => gameId(key)));
    const has = (item: string | number): boolean => held.has(typeof item === 'number' ? item : gameId(item));
    return {
        has,
        amount: (item: string | number) => Number(has(item)),
        hasSpace: () => true,
        findIndex: (item: string | number) => (has(item) ? 0 : -1),
    };
};

const talkAt = async (talk: Talk, quest: string, stage: number | 'complete', carried: string[]): Promise<string[]> => {
    heard = [];
    const quests = new Map<string, PlayerQuest>();
    const getQuest = (id: string) => quests.get(id) ?? quests.set(id, new PlayerQuest(id)).get(id)!;
    Object.assign(getQuest(quest), { progress: stage, complete: stage === 'complete' });
    const player = { getQuest, inventory: holder(carried), bank: holder([]), appearance: { gender: 0 }, displayName: 'Harness' };
    await talk({ player: player as unknown as Player, npc: {} as Npc } as Parameters<Talk>[0]);
    return heard;
};

interface Line {
    who: string;
    talk: Talk;
    stage: number | 'complete';
    says: string;
    /** What is said last, where that was the fault. */
    ends?: string;
    carried?: string[];
}

const described = ({ who, stage, says, carried = [] }: Line): string =>
    `${who} at ${stage}${carried.length ? `, with ${carried}` : ''}: ${says}`;

const PEOPLE: Record<string, Line[]> = {
    [ROMEO_AND_JULIET]: [
        ...[
            { stage: Romeo.notStarted, says: 'lawrence: Hello adventurer, do you seek a quest?' },
            { stage: Romeo.spokenRomeo, says: 'lawrence: Oh to be a father in the times of whiskey.' },
            { stage: Romeo.spokenJuliet, says: 'lawrence: Oh to be a father in the times of whiskey.' },
            { stage: Romeo.spokenFather, says: 'lawrence: Ah, have you found the Apothecary yet? Remember, Cadava potion, for Juliet.' },
            { stage: Romeo.spokenApothecary, says: 'lawrence: Did you find the Apothecary?' },
            { stage: Romeo.julietCrypt, says: 'lawrence: Oh to be a father in the times of whiskey.' },
            { stage: 'complete' as const, says: 'lawrence: Oh to be a father in the times of whiskey.' },
        ].map(line => ({ who: 'Father Lawrence', talk: talkToFatherLawrence, ...line })),
        ...[
            {
                stage: Romeo.notStarted,
                says: 'draul: What are you doing in my house...why the impertinence...the sheer cheek...how dare you violate my personal lodgings....',
            },
            { stage: Romeo.spokenRomeo, says: 'draul: What are you doing here? Snooping around...' },
            {
                stage: Romeo.julietCrypt,
                says: "draul: My poor Juliet....she's dead...dead! I shouldn't have been so hard on her...she was my lovely daughter. Booo hoooo hooooo!",
            },
            { stage: 'complete' as const, says: "draul: I suppose you're quite pleased with yourself now..." },
        ].map(line => ({ who: 'Draul Leptoc', talk: talkToDraul, ...line })),
        ...[
            { stage: Romeo.notStarted, says: 'player: Hello, who are you?' },
            { stage: Romeo.spokenRomeo, says: 'player: Hello.' },
            { stage: Romeo.julietCrypt, says: 'phillipa: Oh, hello again! How was I - do you think I was convincing?' },
            {
                stage: 'complete' as const,
                says: 'phillipa: Hello, I seem to be getting on really well with that dashing lovely dovely, Romeo. Pity about poor Juliet - she missed out there I reckon!',
            },
        ].map(line => ({ who: 'Phillipa', talk: talkToPhillipa, ...line })),
        {
            who: 'Juliet',
            talk: talkToJuliet,
            stage: 'complete',
            says: 'juliet: I sat in that cold crypt for ages waiting for Romeo.',
            ends: 'juliet: Now go away before I call my father!',
        },
        ...[
            {
                ends: 'menu: What do these berries look like? / Where can I get these berries? / How are these berries dangerous? / Ok, thanks.',
            },
            {
                carried: ['rs:cadava_berries'],
                ends: 'item: You hand over the berries, which the Apothecary shakes up in a vial of strange liquid.',
            },
        ].map(line => ({
            who: 'The Apothecary',
            talk: talkToApothecary,
            stage: Romeo.spokenFather,
            says: 'player: Apothecary. Father Lawrence sent me.',
            ...line,
        })),
    ],
    [IMP_CATCHER]: [
        { stage: 0, says: "grayzag: Not now, I'm trying to concentrate on a very difficult spell!" },
        {
            stage: 1,
            says: "grayzag: You're a fool, Harness. Do you really think you'll find four imps out of thousands? Good luck. Ha!",
        },
        { stage: 'complete' as const, says: 'grayzag: So you think finding those beads makes you clever, do you?' },
    ].map(line => ({ who: 'Wizard Grayzag', talk: talkToGrayzag, ...line })),
    [RESTLESS_GHOST]: [
        {
            who: 'Father Aereck',
            talk: talkToAereck,
            stage: 'complete',
            says: 'aereck: Thank you for getting rid of that awful ghost for me! May Saradomin always smile upon you!',
            ends: 'aereck: Sorry, I only had the one quest.',
        },
    ],
    [VAMPIRE_SLAYER]: [
        {
            who: 'Dr Harlow',
            talk: talkToHarlow,
            stage: Vampire.toldHowToKill,
            carried: ['rs:stake'],
            says: "menu: No, you've had enough. / Ok mate.",
        },
    ],
    [PRINCE_ALI]: [
        {
            who: 'Leela',
            talk: talkToLeela,
            stage: Ali.guardDrunk,
            says: "leela: You're back. How are things going with that guard?",
        },
    ],
};

describe.each(Object.entries(PEOPLE))('the people of %s', (quest, lines) => {
    it.each(lines.map((line): [string, Line] => [described(line), line]))(
        '%s',
        async (_what, { talk, stage, says, ends, carried = [] }) => {
            const said = await talkAt(talk, quest, stage, carried);
            // Dr Harlow always asks for his drink first
            expect(said.filter(line => line !== 'harlow: Buy me a drrink pleassh...')[0]).toBe(says);
            if (ends) {
                expect(said.at(-1)).toBe(ends);
            }
        },
    );
});
