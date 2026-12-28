import { PASS } from '@engine/action/hook/action-hook';
import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { takeOne } from '@plugins/items/take-one';
import { isEnteringEastGate, throughEastGate } from '@plugins/objects/doors/varrock-east-gate.plugin';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { Item, Stage, VIALS, carries, gives, goesFrom, isBetween, stageOf } from './stages';

/** The plague sample and the three vials on their way: what breaks them, the chemist of Rimmington, and the search at Varrock's gate. */

const losesAll = (player: Player, item: string): boolean => {
    let hadAny = false;
    while (player.removeFirstItem(item) !== -1) {
        hadAny = true;
    }
    return hadAny;
};

/**
 * No teleport carries them over. The sample's line is Lost City's and RuneScape's.
 *
 * UNVERIFIED (CB-117): the vials with it: the RuneScape wiki of 24 September 2006 ("Teleporting will shatter them"), tip.it of 3 September
 * 2006, both wikis' item pages and Old School's change of 25 July 2019 have it; the RuneScape wiki of 20 May 2007 and Lost City have the
 * sample alone. No source has a line for them, so nothing is said. A film of 2006 would settle it.
 */
export const breakInCrossing = (player: Player): void => {
    VIALS.forEach(vial => losesAll(player, vial));
    if (losesAll(player, Item.sample)) {
        player.sendMessage('The plague sample is too delicate...it disintegrates in the crossing.');
    }
};

/**
 * A fight breaks the vials, the sample not: tip.it, 3 September 2006, and both wikis; "Just don't get into any fights", says Elena.
 *
 * UNVERIFIED (CB-116): that it is the first blow that hurts the player, or that they land; and what is said, which nobody writes down, so nothing
 * is. A film would settle both.
 */
export const breakInFight: combatHitActionHandler = ({ hit, source, target }) => {
    if (hit.damage <= 0 || hit.kind !== 'hit' || !source) {
        return;
    }
    for (const fighter of [source, target]) {
        if (isPlayer(fighter)) {
            VIALS.forEach(vial => losesAll(fighter, vial));
        }
    }
};

// ---- the chemist

const CHEMIST_CLOSES = `Sorry, I'm afraid we're just closing now. You'll have to come back another time.`;
const CANT_WAIT = `This can't wait, I'm carrying a plague sample.`;
const ELENAS_FRIEND = `It's ok, I'm Elena's friend.`;
const FOR_SAMPLE = `I need some more touch paper for this plague sample.`;
const FOR_GUIDOR = `I just need some touch paper for a guy called Guidor.`;

const takesSample = (player: Player): DialogueTree => [
    chemist => [
        Mood.shock,
        `You idiot! A plague sample should be confined to a lab! I'm taking it off you. I'm afraid it's the only responsible thing to do.`,
    ],
    execute(() => {
        if (takeOne(player, Item.sample)) {
            player.sendMessage('He takes the plague sample from you.');
        }
    }),
];
const isForGuidor = (player: Player): DialogueTree => {
    const [who, them] = player.appearance.gender === 0 ? ['man', 'him'] : ['woman', 'her'];
    return [
        player => [Mood.neutral, `Who knows... I just need some touch paper for a guy called Guidor.`],
        chemist => [Mood.neutral, `Guidor? This one's on me then... the poor guy. Sorry for the interrogation.`],
        chemist => [Mood.shifty, `It's just that there've been rumours of a ${who} travelling with the plague on ${them}.`],
        chemist => [Mood.sad, `They're even doing spot checks in Varrock. It's a pharmaceutical disaster!`],
        player => [Mood.neutral, `Oh right... so am I going to be ok carrying these three vials with me?`],
        chemist => [
            Mood.neutral,
            `With touch paper as well? You're asking for trouble. You'd better use my errand boys, outside. Give them a vial each.`,
        ],
        chemist => [
            Mood.neutral,
            `They're not the most reliable people in the world.\nOne's a painter, one's a gambler, and one's a drunk.\nStill if you pay peanuts you'll get monkeys, right?`,
        ],
        chemist => [Mood.neutral, `It's better than entering Varrock with half a laboratory in your napsack.`],
        player => [Mood.happy, `Ok, thanks for your help. I know Elena appreciates it.`],
        chemist => [
            Mood.neutral,
            `Yes well don't stand around here gassing. You'd better hurry if you want to see Guidor... He won't be around for much longer.`,
        ],
        execute(() => {
            if (goesFrom(player, Stage.gaveDistillator, Stage.hasTouchPaper)) {
                gives(player, Item.paper);
                player.sendMessage('He gives you the touch paper.');
            }
        }),
    ];
};
const isAsked = (player: Player): DialogueTree => [
    chemist => [Mood.neutral, CHEMIST_CLOSES],
    ...(carries(player, Item.sample)
        ? [
              options => [
                  CANT_WAIT,
                  [player => [Mood.neutral, CANT_WAIT], leadTo(takesSample)],
                  ELENAS_FRIEND,
                  [
                      player => [Mood.neutral, ELENAS_FRIEND],
                      chemist => [Mood.neutral, `Oh, well that's different then. Must be pretty important to come all this way.`],
                      chemist => [Mood.quiz, `How's everyone doing there anyway? Wasn't there some plague scare?`],
                      options => [
                          FOR_SAMPLE,
                          [
                              player => [Mood.neutral, `That's why I'm here. I need some more touch paper for this plague sample.`],
                              leadTo(takesSample),
                          ],
                          FOR_GUIDOR,
                          [leadTo(isForGuidor)],
                      ],
                  ],
              ],
          ]
        : []),
];
const hasMorePaper = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello again.`],
    chemist => [Mood.quiz, `Oh hello, do you need more touch paper?`],
    ...(carries(player, Item.paper) || player.bank.has(Item.paper)
        ? [
              player => [Mood.happy, `No, I just wanted to say hello.`],
              chemist => [Mood.confused, `Oh.. ok then... hello.`],
              player => [Mood.happy, `Hi.`],
          ]
        : [
              player => [Mood.happy, `Yes please.`],
              chemist => [Mood.happy, `Ok, here you go.`],
              execute(() => {
                  gives(player, Item.paper);
                  player.sendMessage('The chemist gives you some touch paper.');
              }),
          ]),
];
/** To everybody else he talks of lamp oil (npcs/rimmington). */
export const talkToChemist: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!isBetween(player, Stage.gaveDistillator, Stage.knowsTheTruth)) {
        return PASS;
    }
    await dialogue([player, { npc, key: 'chemist' }], stageOf(player) === Stage.gaveDistillator ? isAsked(player) : hasMorePaper(player));
    return undefined;
};

// ---- Varrock's gate

const GATE_GUARD = 'rs:guard:7';
const NAMES: Record<string, string> = {
    [Item.ethenea]: 'ethenea',
    [Item.honey]: 'liquid honey',
    [Item.broline]: 'sulphuric broline',
};
/** Four ticks a vial, Lost City's p_delay(3). The sample and the paper he does not find. */
export const isSearched: objectInteractionActionHandler = async action => {
    const { player } = action;
    const guard = npcNear(player, GATE_GUARD, 5);
    if (!isEnteringEastGate(player) || !guard || !isBetween(player, Stage.gaveDistillator, Stage.hasTouchPaper)) {
        return PASS;
    }
    const speakers = [player, { npc: guard, key: 'guard' }];
    const isHalted = await dialogue(speakers, [
        guard => [
            Mood.neutral,
            `Halt. I need to conduct a search on you. There have been reports of someone bringing a virus into Varrock.`,
        ],
    ]);
    if (!isHalted) {
        return undefined;
    }
    player.sendMessage('The guard searches you.');
    if (!(await waitsThere(player, 3))) {
        return undefined;
    }
    for (const vial of VIALS) {
        if (takeOne(player, vial)) {
            player.sendMessage(`He takes the vial of ${NAMES[vial]} from you.`);
            if (!(await waitsThere(player, 3))) {
                return undefined;
            }
        }
    }
    if (await dialogue(speakers, [guard => [Mood.neutral, `You may now pass.`]])) {
        await throughEastGate(action);
    }
    return undefined;
};
