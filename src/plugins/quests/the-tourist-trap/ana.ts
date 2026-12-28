import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { playerDeathRulesActionHandler } from '@engine/action/pipe/player-death-rules.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { setTeleportRule } from '@plugins/combat/core/teleblock';
import { setDropRule } from '@plugins/items/item-rules';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { onObstacle } from '@plugins/skills/agility/obstacles';
import { takeExactly, takeItems } from '@plugins/travel/fare';
import { inDesert } from '@plugins/world/desert-heat';
import { GUARDS, anaIsTaken, isInCamp, isSeenThrough, locksUp, looksLikeSlave, nearest, shouts } from './guards';
import {
    ANA_IN_BARREL,
    BARREL,
    METAL_KEY,
    Stage,
    anasPlace,
    carries,
    holdsAna,
    isDone,
    isUnderWay,
    losesAna,
    reaches,
    stageOf,
    stateOf,
    update,
} from './stages';
import { comesTo, talks } from './talk';

/**
 * Ana at her rock in the mine, and Ana in a barrel: ana.rs2, and the talk after the first, which both games of today have and Lost City not.
 */
export const ANA = 'rs:ana';
/** The spawn, which is she or nobody (varbit 2805). */
export const ANA_SPAWN = 'rs:unnamed_4984';
const BOXED = { npc: 'rs:ana:4982', key: 'ana', name: 'Ana (in a Barrel)' };
const EARSHOT = 6;

/** Whoever boasts of a key or of getting past the guards is heard by one. */
const overhears = async (player: Player, hasKey: boolean): Promise<void> => {
    const guard = nearest(player, GUARDS, EARSHOT) ?? nearest(player, GUARDS, 15);
    if (!guard || isDone(player)) {
        return;
    }
    await onObstacle(player, async () => {
        shouts(guard, player, hasKey ? 'I heard that! So you used a key did you?!' : 'I heard that! So you managed to sneak in did you!');
        await activeWorld.ticks(3);
        if (hasKey && carries(player, METAL_KEY)) {
            shouts(guard, player, `Right, we'll have that key off you!`);
            takeItems(player, gameId(METAL_KEY), 1);
            await activeWorld.ticks(2);
        }
        shouts(guard, player, 'Guards! Guards!');
        await activeWorld.ticks(2);
    });
    await locksUp(player, guard);
};

const getsYouOut = (): DialogueTree => [
    player => [Mood.shifty, `I want to try and get you out of here.`],
    ana => [
        Mood.confused,
        `Wow! You're brave. How do you propose we do that? In case you hadn't noticed, this place is quite well guarded.`,
    ],
    options => [`We could try to sneak out.`, [leadTo(sneakOut)], `Have you got any suggestions?`, [leadTo(anySuggestions)]],
];
const sneakOut = (): DialogueTree => [
    player => [Mood.neutral, `We could try to sneak out.`],
    ana => [
        Mood.happy,
        `That doesn't sound very likely. How did you get in here anyway? Did you deliberately hand yourself over to the guards? Ha, ha ha ha! Sorry, just kidding.`,
    ],
    options => [
        `I managed to sneak past the guards.`,
        [leadTo(sneakedPast)],
        `Huh, these guards are rubbish, it was easy to sneak past them!`,
        [leadTo(rubbishGuards)],
    ],
];
const sneakedPast = (): DialogueTree => [
    player => [Mood.neutral, `I managed to sneak past the guards.`],
    ana => [Mood.confused, `Hmm, impressive, but can you so easily sneak out again? How did you manage to get through the gate?`],
    options => [`I have a key.`, [leadTo(hasKey)], `It's a trade secret!`, [leadTo(tradeSecret)]],
];
const hasKey = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I have a key.`],
    comesTo(player, () => overhears(player, true)),
];
const rubbishGuards = (player: Player): DialogueTree => [
    player => [Mood.happy, `Huh, these guards are rubbish, it was easy to sneak past them!`],
    comesTo(player, () => overhears(player, false)),
];
const tradeSecret = (): DialogueTree => [
    player => [Mood.happy, `It's a trade secret!`],
    ana => [
        Mood.quiz,
        `Oh, right, well, I guess you know what you're doing. Anyway, I have to get back to work. The guards will come along soon and give us some trouble else.`,
    ],
];
const anySuggestions = (): DialogueTree => [
    player => [Mood.neutral, `Have you got any suggestions?`],
    ana => [Mood.quiz, `Hmmm, let me think...`],
    ana => [Mood.quiz, `Hmmm.`],
    ana => [Mood.sad, `No, sorry...`],
    ana => [Mood.quiz, `The only thing that gets out of here is the rock that we mine.`],
    ana => [
        Mood.neutral,
        `Not even the dead get a decent funeral. Bodies are just thrown down disused mine holes. It's very disrespectful...`,
    ],
    options => [
        `Okay, I'll check around for another way to try and get out.`,
        [leadTo(anotherWay)],
        `How does the rock get out?`,
        [leadTo(howRockGetsOut)],
    ],
];
const anotherWay = (): DialogueTree => [
    player => [Mood.neutral, `Okay, I'll check around for another way to try and get out.`],
    ana => [Mood.neutral, `Good luck!`],
];
const howRockGetsOut = (): DialogueTree => [
    player => [Mood.neutral, `How does the rock get out?`],
    ana => [
        Mood.neutral,
        `Well, we mine it in this section, then someone scoops it into a barrel. The barrels are loaded onto a mine cart. Then they're deposited near the surface lift.`,
    ],
    ana => [Mood.neutral, `I have no idea where they go from there. But that's not going to help us, is it?`],
    options => [
        `Maybe? I'll come back to you when I have a plan.`,
        [leadTo(whenIHavePlan)],
        `Where would I get one of those barrels from?`,
        [leadTo(whereFromBarrels)],
    ],
];
const oftenInTrouble = (): DialogueTree => [
    player => [Mood.quiz, `Do you get into trouble with guards often?`],
    ana => [Mood.happy, `No, not really, because I'm usually working very hard. Come to think of it, I'd better get back to work.`],
    options => [`Do you enjoy it down here?`, [leadTo(enjoysIt)], `Okay, see ya!`, [leadTo(seeYa)]],
];
const enjoysIt = (): DialogueTree => [
    player => [Mood.neutral, `Do you enjoy it down here?`],
    ana => [Mood.confused, `Of course not! I just don't have much choice about it a the moment.`],
    options => [
        `I want to try and get you out of here.`,
        [leadTo(getsYouOut)],
        `Do you have any ideas about how we can get out of here?`,
        [leadTo(anyIdeas)],
    ],
];
const seeYa = (): DialogueTree => [player => [Mood.neutral, `Okay, see ya!`], ana => [Mood.neutral, `Goodbye and good luck!`]];
const anyIdeas = (): DialogueTree => [
    player => [Mood.neutral, `Do you have any ideas about how we can get out of here?`],
    ana => [
        Mood.quiz,
        `Hmmm, not really, I would have tried them already if I did. The guards seem to live in the compound. How did you get in there anyway?`,
    ],
    options => [
        `I managed to sneak past the guards.`,
        [leadTo(sneakedPast)],
        `Huh, these guards are rubbish, it was easy to sneak past them!`,
        [leadTo(rubbishGuards)],
    ],
];
const whatSurprise = (): DialogueTree => [
    player => [Mood.neutral, `What kind of surprise did you get?`],
    ana => [
        Mood.angry,
        `Well, I was just touring the desert looking for the nomad tribe to the West. And I was set upon by these armoured men.`,
    ],
    ana => [
        Mood.quiz,
        `I think that the guards think I am an escaped prisoner. They didn't understand that I was exploring the desert as an adventurer.`,
    ],
];
const backToAlKharid = (): DialogueTree => [
    player => [Mood.neutral, `Do you want to go back to Al Kharid?`],
    ana => [
        Mood.happy,
        `Sure, I miss my Mum, her name is Irena and she is probably waiting for me. How do you propose we get out of here though?`,
    ],
    ana => [
        Mood.neutral,
        `I'm sure you've noticed the many square jawed guards around here. You look like you can handle yourself, but I have my doubts that you can take them all on!`,
    ],
];

const whenIHavePlan = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Maybe? I'll come back to you when I have a plan.`],
    ana => [
        Mood.neutral,
        `Okay, well, I'm not going anywhere! <col=000080>-- Ana nods at a nearby guard!--</col> Unless he feels generous enough to let me go! <col=000080>-- The guard ignores the comment. --</col>`,
    ],
    ana => [Mood.neutral, `Oh well, I'd better get back to work, you take care!`],
];
const BACK_TO_WORK = `Anyway, I have to get back to work. The guards will come along soon and give us some trouble else.`;
const gotThat = (): DialogueTree => [
    player => [Mood.neutral, `Okay, yep, I've got that.`],
    ana => [Mood.neutral, `Good, just make sure you keep it in mind. ${BACK_TO_WORK}`],
];
const onlyWay = (): DialogueTree => [
    player => [Mood.neutral, `Well, we'll see, it might be the only way.`],
    ana => [Mood.sad, `No, there has to be a better way! ${BACK_TO_WORK}`],
];
const ANSWERS = [`Okay, yep, I've got that.`, [leadTo(gotThat)], `Well, we'll see, it might be the only way.`, [leadTo(onlyWay)]];
const whereFromBarrels = (): DialogueTree => [
    player => [Mood.neutral, `Where would I get one of those barrels from?`],
    ana => [Mood.quiz, `Well, you would get one from around by the lift area. But why would you want one of those?`],
    options => [
        `Er no reason! Just wondering.`,
        [
            player => [Mood.shifty, `Er no reason! Just wondering.`],
            ana => [
                Mood.angry,
                `Hmmm, just don't get any funny ideas... I am not going to get into one of those barrels! Okay, have you got that?`,
            ],
            options => ANSWERS,
        ],
        `I could try to sneak you out if you were in a barrel!`,
        [
            player => [Mood.happy, `I could try to sneak you out if you were in a barrel!`],
            ana => [Mood.angry, `There is no way you are getting me into a barrel. No WAY! DO you understand?`],
            options => ANSWERS,
        ],
    ],
];

const tellsName = (): DialogueTree => [
    ana => [
        Mood.quiz,
        `My name? Oh, how sweet, my name is Ana. I come from Al Kharid though we've only recently moved there. I was born, and did most of my growing up, in Varrock. I thought the desert might be interesting.`,
    ],
    ana => [Mood.quiz, `What a surprise I got!`],
    options => [
        `What kind of surprise did you get?`,
        [leadTo(whatSurprise)],
        `Do you want to go back to Al Kharid?`,
        [leadTo(backToAlKharid)],
    ],
];
const meets: DialogueTree = [
    player => [Mood.neutral, `Hello!`],
    ana => [Mood.quiz, `Hello there, I don't think I've seen you before.`],
    options => [
        `No, I'm new here!`,
        [
            player => [Mood.neutral, `No, I'm new here!`],
            ana => [
                Mood.happy,
                `I thought so you know! How do you like the hospitality down here? Not exactly Al Kharid town style is it? Well, I guess I'd better get back to work.`,
            ],
            ana => [Mood.sad, `Don't want to get into trouble with the guards again.`],
            options => [
                `Do you get into trouble with guards often?`,
                [leadTo(oftenInTrouble)],
                `I want to try and get you out of here.`,
                [leadTo(getsYouOut)],
            ],
        ],
        `What's your name.`,
        [player => [Mood.neutral, `What's your name.`], leadTo(tellsName)],
    ],
];
/** Both games' second talk, whose faces nobody has: those of the first. */
const meetsAgain: DialogueTree = [
    player => [Mood.neutral, `Hello again!`],
    ana => [Mood.quiz, `Hello there, how's it going? Do you have a plan to get out of here yet?`],
    options => [
        `Not yet, sorry, what's your name again?`,
        [player => [Mood.neutral, `Not yet, sorry, what's your name again?`], leadTo(tellsName)],
        `Well, I'm working on it, have you got any suggestions?`,
        [
            player => [Mood.neutral, `Well, I'm working on it, have you got any suggestions?`],
            // Her answer to the first talk's question, without the question
            leadTo(() => anySuggestions().slice(1)),
        ],
        `Not yet, have you been in any more trouble with the guards?`,
        [
            player => [Mood.neutral, `Not yet, have you been in any more trouble with the guards?`],
            ana => [
                Mood.happy,
                `No, not not so far. I've been working very hard. Not like some people I know <col=000080>-- She cocks a smirk at you. --</col>`,
            ],
            options => [`Do you enjoy it down here?`, [leadTo(enjoysIt)], `Okay, see ya!`, [leadTo(seeYa)]],
        ],
    ],
];

export const talkToAna = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (!isUnderWay(player)) {
        player.sendMessage('This slave does not appear interested in talking to you.');
        return;
    }
    if (!looksLikeSlave(player)) {
        const guard = nearest(player, GUARDS, EARSHOT);
        npc.say('Ooops... looks like a guard has seen your fancy clothes.');
        if (guard && (await waitsThere(player, 2))) {
            await isSeenThrough(player, guard);
        }
        return;
    }
    const { hasMetAna } = stateOf(player);
    update(player, { hasMetAna: true });
    await talks([player, { npc, key: 'ana' }], hasMetAna ? meetsAgain : meets);
};

// --- Into the barrel ---

export const usesOnAna = async ({ player, npc, item }: ItemOnNpcAction): Promise<void> => {
    if (item.itemId !== gameId(BARREL)) {
        await dialogue([player, { npc, key: 'ana' }], [ana => [Mood.happy, `Thanks, but I don't need that... really!`]]);
        return;
    }
    if (isDone(player)) {
        await dialogue([player, { npc, key: 'ana' }], [ana => [Mood.neutral, `I think you might have me confused with someone else.`]]);
        return;
    }
    if (!isUnderWay(player) || anasPlace(player) !== 'rock') {
        return;
    }
    const isSecondTime = stageOf(player) >= Stage.caughtAna;
    const heard = await dialogue(
        [player, { npc, key: 'ana' }],
        [
            ana => [
                Mood.angry,
                isSecondTime
                    ? `Hey, what do you think you're doing? Leave me alone and let me get on with my work. Else we'll both be in trouble. Oh no, NOT AGAIN!`
                    : `Hey, what do you think you're doing?`,
            ],
        ],
    );
    if (!heard || anasPlace(player) !== 'rock') {
        return;
    }
    takeExactly(player, [BARREL, 1]);
    player.giveItem(gameId(ANA_IN_BARREL));
    reaches(player, Stage.caughtAna);
    // She is gone from her rock as she is in the barrel
    losesAna(player);
    player.forceChat(`Shush... It's for your own good!`);
    if (await waitsThere(player, 1)) {
        await dialogue(
            [player, BOXED],
            [
                ana => [
                    Mood.angry,
                    `<col=0000ff>-- You manage to squeeze Ana into the barrel, --</col>\n<col=0000ff>-- despite her many complaints. --</col>\nI djont fit in dis bawwel...\nWet me out!!`,
                ],
            ],
        );
    }
};

export const looksAtBarrel = async ({ player }: ItemInteractionAction): Promise<void> => {
    await dialogue(
        [player, BOXED],
        [
            ana => [
                Mood.angry,
                `<col=000080>-- Ana looks pretty angry, she starts shouting at you. --</col>\nGet me out of here! Do you hear me!\nGet me OUT OF HERE I say!`,
            ],
        ],
    );
};

// --- Not so easily rid of ---

const isLetOut = async (player: Player): Promise<void> => {
    await dialogue([player, BOXED], [ana => [Mood.idle, `You drop the barrel on the floor, Ana gets out.`]]);
    if (!holdsAna(player)) {
        return;
    }
    anaIsTaken(player);
    const guard = nearest(player, GUARDS, 15);
    await onObstacle(player, async () => {
        player.sendMessage(`Ana's outburst attracts the guards, they come running over.`);
        await activeWorld.ticks(3);
        shouts(guard, player, `Hey! What's going on here then?`);
        await activeWorld.ticks(3);
        player.sendMessage('The guards drag Ana away and then throw you into a cell.');
    });
    await locksUp(player, guard);
};
/** She does not lie about for others to pick up, nor stay with who died: she goes back to her rock. UNVERIFIED (MF-201 u): that is ours, so that there is never a second Ana. */
export const diesWithAna: playerDeathRulesActionHandler = ({ player, rules }) => {
    if (rules.dropItems && takeItems(player, gameId(ANA_IN_BARREL), 1)) {
        losesAna(player);
    }
};
/** In the camp she gets out and is heard; outside she will not be left behind. */
export const watchesOverBarrel = (): void => {
    setDropRule('the-tourist-trap', (player, { itemId }) => {
        if (itemId !== gameId(ANA_IN_BARREL)) {
            return false;
        }
        if (isInCamp(player.position)) {
            void isLetOut(player);
        } else {
            void dialogue(
                [player, BOXED],
                [
                    ana => [
                        Mood.confused,
                        `You can't drop me here! ${inDesert(player.position) ? `I'll die in the desert on my own. ` : ''}Take me to the Shantay pass near Al Kharid.`,
                    ],
                ],
            );
        }
        return true;
    });
    setTeleportRule('the-tourist-trap', player => {
        if (!holdsAna(player)) {
            return false;
        }
        void dialogue(
            [player, BOXED],
            [
                ana => [
                    Mood.idle,
                    `<col=000080>-- You can't teleport while holding the barrel, it's just too difficult to concentrate. --</col>`,
                ],
            ],
        );
        return true;
    });
};
