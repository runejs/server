import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { GUARDS, locksUp, nearest, shouts } from './guards';
import {
    BEDABIN_KEY,
    CELL_KEY,
    IRON_KEY,
    METAL_KEY,
    PLANS,
    Stage,
    carries,
    isDone,
    owns,
    reaches,
    stageOf,
    stateOf,
    update,
} from './stages';
import { comesTo, talks } from './talk';

/**
 * Captain Siad upstairs, over his books, his desk and his chest: captain_siad.rs2 and quest_desertrescue.rs2. One search goes unseen for each time he is
 * led to look elsewhere, so he has to be talked to again for the next.
 */
export const SIAD = 'rs:captain_siad';
export const CHEST = 2677;
export const DESK = 18902;
export const BOOKCASES = { sailing: 2678, others: [11767, 11698] };
const NEAR = 10;
/** Of the lies the dragon works once in ten, and the others once in four (Lost City). */
const DRAGON = 10;
const FIRE = 4;

/** Those he has just been led away from, until they have used it. */
const distracted = new WeakSet<Player>();
const distracts = (player: Player): void => {
    distracted.add(player);
};
const knowsOfPlans = (player: Player): boolean => stageOf(player) >= Stage.hasBedabinKey;

/** UNVERIFIED (MF-201 i): that after the quest his men no longer come. Lost City's code has it the other way round, plainly by a slip. */
const callsGuards = async (player: Player): Promise<void> => {
    if (isDone(player)) {
        return;
    }
    const guard = nearest(player, GUARDS, NEAR);
    shouts(guard, player, 'Hey, you there!');
    if (await waitsThere(player, 2)) {
        shouts(guard, player, `You're in some serious trouble now!`);
        if (await waitsThere(player, 2)) {
            await locksUp(player, guard);
        }
    }
};

const wantsChat = (): DialogueTree => [
    player => [Mood.happy, `I wanted to have a chat?`],
    siad => [Mood.angry, `You don't belong in here, get out!`],
    options => [
        `But I just need two minutes of your time?`,
        [leadTo(twoMinutes)],
        `Prepare to die!`,
        [leadTo(preparesToDie)],
        `All the slaves have broken free!`,
        [leadTo(slavesAreFree)],
        `Fire! Fire!`,
        [leadTo(criesFire)],
        `You seem to have a lot of books!`,
        [leadTo(hasManyBooks)],
    ],
];
const twoMinutes = (): DialogueTree => [
    player => [Mood.neutral, `But I just need two minutes of your time?`],
    siad => [Mood.confused, `Well, okay, but very quickly. I am a very busy person you know!`],
    options => [
        `Well, er... erm, I err....`,
        [leadTo(stammers)],
        `Oh my, a dragon just flew straight past your window!`,
        [leadTo(seesDragon)],
    ],
];
const seesDragon = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Oh my, a dragon just flew straight past your window!`],
    leadTo(() =>
        randomBetween(1, DRAGON) === 1
            ? [
                  execute(() => distracts(player)),
                  text => `The captain seems distracted with what you just said. The captain looks out of the window for the dragon.`,
              ]
            : [
                  siad => [Mood.angry, `Really! Where? I don't see any dragons? Now, please get out of my office, I have work to do.`],
                  execute(() => player.sendMessage('The Captain goes back to his work.')),
              ],
    ),
];
const whatsItToYou = (player: Player): DialogueTree => [
    player => [Mood.quiz, `What's it got to do with you?`],
    siad => [Mood.angry, `This happens to be my office. Now explain yourself before I run you through!`],
    options => [
        ...(knowsOfPlans(player) ? [`I'm here to take your plans, hand them over now or I'll kill you!`, [leadTo(takesPlans)]] : []),
        `The guard downstairs said you were lonely.`,
        [leadTo(saidLonely)],
        `I need to service your chest.`,
        [leadTo(servicesChest)],
    ],
];
const hasManyBooks = (player: Player): DialogueTree => [
    player => [Mood.happy, `You seem to have a lot of books!`],
    siad => [Mood.angry, `Yes, I do. Now please get to the point?`],
    options => [
        `How long have you been interested in books?`,
        [leadTo(sinceWhen)],
        `I could get you some books!`,
        [leadTo(couldGetBooks)],
        ...(stateOf(player).knowsOfSailing ? [`So, you're interested in sailing?`, [leadTo(likesSailing)]] : []),
    ],
];
const sinceWhen = (): DialogueTree => [
    player => [Mood.neutral, `How long have you been interested in books?`],
    siad => [Mood.angry, `Long enough to know when someone is stalling!`],
    siad => [Mood.angry, `Please state your business or get out!`],
];
const couldGetBooks = (): DialogueTree => [
    player => [Mood.neutral, `I could get you some books!`],
    siad => [Mood.happy, `Oh, really!`],
    siad => [Mood.angry, `Sorry, not interested!`],
];
const likesSailing = (): DialogueTree => [
    player => [Mood.neutral, `So, you're interested in sailing?`],
    siad => [Mood.happy, `Well, yes actually... It's been a passion of mine for some years...`],
    options => [
        `I could tell by the cut of your jib.`,
        [leadTo(cutOfYourJib)],
        `Not much sailing to be done around here though?`,
        [leadTo(notMuchSailing)],
    ],
];
const notMuchSailing = (): DialogueTree => [
    player => [Mood.neutral, `Not much sailing to be done around here though?`],
    siad => [Mood.angry, `Well of course there isn't, we're surrounded by desert. Now, why are you here exactly?`],
    options => [
        `Oh my, a dragon just flew straight past your window!`,
        [leadTo(seesDragon)],
        `Well, er... erm, I err....`,
        [leadTo(stammers)],
    ],
];
const cutOfYourJib = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I could tell by the cut of your jib.`],
    siad => [Mood.happy, `Oh yes? Really?`],
    text => `-- The Captain looks flattered. --`,
    siad => [Mood.happy, `Well, I was quite a catch in my day you know!`],
    execute(() => distracts(player)),
    text => `The Captain starts rambling on about his days as a salty sea dog. He looks quite distracted...`,
];
const takesPlans = (player: Player): DialogueTree => [
    player => [Mood.angry, `I'm here to take your plans, hand them over now or I'll kill you!`],
    comesTo(player, () => callsGuards(player)),
];
const preparesToDie = (player: Player): DialogueTree => [
    player => [Mood.angry, `Prepare to die!`],
    siad => [Mood.angry, `I'll teach you a lesson!`],
    comesTo(player, () => callsGuards(player)),
];
const slavesAreFree = (player: Player): DialogueTree => [
    player => [Mood.shock, `All the slaves have broken free!`],
    leadTo(() =>
        randomBetween(1, FIRE) === 1
            ? [
                  execute(() => distracts(player)),
                  text =>
                      `The captain seems distracted with what you just said. The captain looks out of the window to see if there are any prisoners escaping.`,
              ]
            : [
                  siad => [
                      Mood.angry,
                      `Don't talk rubbish, the warning siren isn't sounding. Now state your business before I have you thrown out.`,
                  ],
                  options => [
                      ...(knowsOfPlans(player)
                          ? [`I'm here to take your plans, hand them over now or I'll kill you!`, [leadTo(takesPlans)]]
                          : []),
                      `The guard downstairs said you were lonely.`,
                      [leadTo(saidLonely)],
                      `I need to service your chest.`,
                      [leadTo(servicesChest)],
                  ],
              ],
    ),
];
const saidLonely = (): DialogueTree => [
    player => [Mood.shifty, `The guard downstairs said you were lonely.`],
    siad => [Mood.quiz, `Well, I most certainly am not lonely!`],
    siad => [Mood.angry, `I'm an incredibly busy man you know! Now, get to the point, what do you want?`],
    options => [`Well, er... erm, I err....`, [leadTo(stammers)], `I need to service your chest.`, [leadTo(servicesChest)]],
];
const criesFire = (player: Player): DialogueTree => [
    player => [Mood.shock, `Fire! Fire!`],
    leadTo(() =>
        randomBetween(1, FIRE) === 1
            ? [
                  execute(() => distracts(player)),
                  text =>
                      `The captain seems distracted with what you just said. The captain looks out of the window to see if there is a fire.`,
              ]
            : [
                  siad => [Mood.angry, `Where's the fire? I don't see any fire? Stop messing me around and state your business!`],
                  options => [
                      `It's down in the lower mines, sound the alarm!`,
                      [leadTo(inLowerMines)],
                      `Oh yes, you're right, they must have put it out!`,
                      [leadTo(putItOut)],
                  ],
              ],
    ),
];
const inLowerMines = (): DialogueTree => [
    player => [Mood.neutral, `It's down in the lower mines, sound the alarm!`],
    siad => [Mood.angry, `You go and sound the alarm, I can't see anything wrong with the mine. Have you seen the fire yourself?`],
    options => [`Yes actually!`, [leadTo(sawItActually)], `Er, no, one of the slaves told me.`, [leadTo(slaveTold)]],
];
const sawItActually = (): DialogueTree => [
    player => [Mood.shifty, `Yes actually!`],
    siad => [Mood.angry, `Well, why didn't you raise the alarm?`],
    options => [
        `I don't know where the alarm is.`,
        [leadTo(whereIsAlarm)],
        `I was so concerned for your safety that I rushed to save you.`,
        [leadTo(concernedForYou)],
    ],
];
const whereIsAlarm = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I don't know where the alarm is.`],
    siad => [
        Mood.angry,
        `That's the most ridiculous thing I've heard. Who are you? Where do you come from? It doesn't matter... Guards! Show this person out!`,
    ],
    comesTo(player, () => callsGuards(player)),
];
const concernedForYou = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I was so concerned for your safety that I rushed to save you.`],
    siad => [
        Mood.angry,
        `Well, that's very good of you. But as you can see, I am very fine and well thanks! Now, please leave so that I can get back to my work.`,
    ],
    execute(() => player.sendMessage('The Captain goes back to his desk.')),
];
const servicesChest = (player: Player): DialogueTree => [
    player => [Mood.shifty, `I need to service your chest.`],
    siad => [Mood.quiz, `You need to what?`],
    player => [Mood.shifty, `I need to service your chest?`],
    siad => [Mood.angry, `There's nothing wrong with the chest, it's fine, now get out!`],
    options => [
        ...(knowsOfPlans(player) ? [`I'm here to take your plans, hand them over now or I'll kill you!`, [leadTo(takesPlans)]] : []),
        `Fire! Fire!`,
        [leadTo(criesFire)],
        `Oh my, a dragon just flew straight past your window!`,
        [leadTo(seesDragon)],
    ],
];
const putItOut = (): DialogueTree => [
    player => [Mood.neutral, `Oh yes, you're right, they must have put it out!`],
    siad => [Mood.angry, `Good, now perhaps you can leave me in peace? After all I do have some work to do.`],
    options => [`Er, yes okay then.`, [leadTo(willGo)], `Well, er... erm, I err....`, [leadTo(stammers)]],
];
const stammers = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Well, er... erm, I err....`],
    siad => [Mood.angry, `Come on, spit it out! Right that's it! Guards!`],
    comesTo(player, () => callsGuards(player)),
];
const slaveTold = (): DialogueTree => [
    player => [Mood.neutral, `Er, no, one of the slaves told me.`],
    siad => [
        Mood.angry,
        `Well... you can't believe them, they're all a bunch of convicts. Anyway, it doesn't look as if there is a fire down there. So I'm going to get on with my work. Please remove yourself from my office.`,
    ],
];
const willGo = (): DialogueTree => [
    player => [Mood.neutral, `Er, yes okay then.`],
    siad => [Mood.angry, `Good! Please remove yourself from my office.`],
];

const asks: DialogueTree = [
    siad => [Mood.angry, `What are you doing in here?`],
    options => [
        `I wanted to have a chat?`,
        [leadTo(wantsChat)],
        `What's it got to do with you?`,
        [leadTo(whatsItToYou)],
        `Prepare to die!`,
        [leadTo(preparesToDie)],
        `All the slaves have broken free!`,
        [leadTo(slavesAreFree)],
        `Fire! Fire!`,
        [leadTo(criesFire)],
    ],
];
/** UNVERIFIED (MF-201 j): that he has no time once the plans are out of his chest: Lost City's alone. */
const talk = async (player: Player, npc: NpcInteractionAction['npc']): Promise<void> => {
    await talks(
        [player, { npc, key: 'siad' }],
        owns(player, PLANS) ? [siad => [Mood.angry, `I don't have time to talk to you. Move along please!`]] : asks,
    );
};
export const talkToSiad = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    player.sendMessage('The captain looks up from his work as you address him.');
    if (await waitsThere(player, 2)) {
        await talk(player, npc);
    }
};
/** Caught at his things, one has to say something. */
const isCaught = async (player: Player): Promise<void> => {
    const siad = nearest(player, [SIAD], NEAR);
    if (siad) {
        await talk(player, siad);
    }
};
/** Whether he looks away now; it is used up with that. */
const looksAway = (player: Player): boolean => distracted.delete(player);

export const searchesBooks = async ({ player }: ObjectInteractionAction): Promise<void> => {
    update(player, { knowsOfSailing: true });
    await dialogue([player], [text => `You notice several books on the subject of sailing.`]);
};

/**
 * One script for the desk, the table beside it and the one downstairs with the bowl on it, which are one object: whichever of the keys one has not. The
 * wrought iron one, which it calls the main gate's too, for whoever has once been out with Ana.
 *
 * UNVERIFIED (MF-201 k): that he does not mind. Old School's transcript heads the search "when he is distracted", its guide and Lost City ask for nothing.
 */
export const searchesDesk = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage(`You search the captains desk while he's not looking...`);
    const keys: [key: string, found: string][] = [
        [CELL_KEY, `You find a cell door key.`],
        [METAL_KEY, `You find the key to the main gate.`],
        ...(stageOf(player) >= Stage.escaped ? [[IRON_KEY, `You find the key to the main gate.`] as [string, string]] : []),
    ];
    const found = keys.filter(([key]) => !carries(player, key));
    if (!found.length) {
        player.sendMessage('...but you find nothing of interest.');
        return;
    }
    found.forEach(([key]) => giveOrDrop(player, { itemId: gameId(key), amount: 1 }));
    await dialogue(
        [player],
        found.map(([key, words]) => (item: unknown) => [key, words]),
    );
};

const unlocks = async (player: Player): Promise<void> => {
    if (!carries(player, BEDABIN_KEY)) {
        player.sendMessage('This chest needs a key to unlock it.');
        return;
    }
    if (owns(player, PLANS) || stageOf(player) >= Stage.learnedDarts) {
        player.sendMessage('The chest is empty.');
        return;
    }
    reaches(player, Stage.hasPlans);
    giveOrDrop(player, { itemId: gameId(PLANS), amount: 1 });
    await dialogue(
        [player],
        [
            item => [
                PLANS,
                `While the Captain's distracted, you quickly unlock the chest with the Bedabins' copy of the key. You take out the plans.`,
            ],
        ],
    );
};
export const opensChest = async ({ player }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
    if (looksAway(player)) {
        await unlocks(player);
        return;
    }
    player.sendMessage('The captain spots you before you manage to open the chest...');
    if (await waitsThere(player, 2)) {
        await isCaught(player);
    }
};
