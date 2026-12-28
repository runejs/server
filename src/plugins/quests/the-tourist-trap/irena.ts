import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { freeTileAround } from '@plugins/combat/core/squares';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { onObstacle } from '@plugins/skills/agility/obstacles';
import { takeExactly } from '@plugins/travel/fare';
import { isHere, nearest } from './guards';
import { ANA_IN_BARREL, IRON_KEY, QUEST_ID, Stage, carries, holdsAna, isDone, reaches, stageOf, stateOf, update } from './stages';

/**
 * Irena by the Shantay Pass, at the beginning and at the end: irena.rs2 and the end of ana.rs2. Two NPCs stand there: one that weeps, and from Ana's return
 * on one that does not (varbit 2807).
 *
 * UNVERIFIED (MF-201 b): the beginning is Lost City's and the RuneScape wiki's, which agree but for the remake's last lines (both games have those); Old
 * School asks less. A film of it from between 30 October 2006 and the summer of 2007 would settle it.
 */
export const IRENA = ['rs:irena', 'rs:irena:4988'];
const HAPPY_IRENA = 'rs:unnamed_4987';
const ANA = 'rs:ana';
const BOXED_ANA = 'rs:ana:4982';
const WAVES = 863;
const XP = 4650;

const promises = (player: Player): DialogueTree => [
    options => [
        `Okay Irena, calm down. I'll get your daughter back for you.`,
        [
            player => [Mood.shifty, `Okay Irena, calm down. I'll get your daughter back for you.`],
            irena => [Mood.happy, `That would be great! That's really very nice of you! She was wearing a red silk scarf when she left.`],
            execute(() => {
                if (stageOf(player) === Stage.notStarted) {
                    player.setQuestProgress(QUEST_ID, Stage.started);
                }
            }),
            irena => [Mood.happy, `Oh thank you! You've made me a very happy mother, I just hope it's not too late!`],
            player => [Mood.quiz, `Do you have any ideas on where she may have gone?`],
            irena => [
                Mood.sad,
                `I did go looking for her myself and I came across some footprints just a little way south. I'm worried that they lead to the desert mining camp!`,
            ],
        ],
        `No, sorry, I'm just too busy!`,
        [
            player => [Mood.neutral, `No, sorry, I'm just too busy!`],
            irena => [Mood.sad, `Oh really, is there no way I can persuade you to help me?`],
        ],
    ],
];
const WHEN = `When did she go into the desert?`;
const WHAT_FOR = `What did she go into the desert for?`;
const REWARD = `Is there a reward if I get her back?`;
const LOOK = `I'll look for your daughter.`;
const whenDidSheGo = (): DialogueTree => [
    player => [Mood.neutral, WHEN],
    irena => [Mood.sad, `*Sob* she went in there just a few days ago, *Sob* she said she would be back yesterday.`],
    irena => [Mood.sad, `*Sob* And she's not...`],
    options => [WHAT_FOR, [leadTo(whatFor)], REWARD, [leadTo(isThereReward)], LOOK, [leadTo(willLook)]],
];
const whatFor = (): DialogueTree => [
    player => [Mood.neutral, WHAT_FOR],
    text => `Irena's bottom lip trembles a little.`,
    irena => [
        Mood.sad,
        `She was just travelling, a tourist you might say. *Sob* She said she would be safe and now she could be. *Whhhhhaaaaa*`,
    ],
    text => `Irena cries her heart out in front of you.`,
    options => [WHEN, [leadTo(whenDidSheGo)], REWARD, [leadTo(isThereReward)], LOOK, [leadTo(willLook)]],
];
const isThereReward = (player: Player): DialogueTree => [
    player => [Mood.neutral, REWARD],
    irena => [Mood.sad, `Well, yes, you'll have my gratitude young ${player.appearance.gender === 0 ? 'man' : 'lady'}.`],
    irena => [
        Mood.sad,
        `And I'm sure that Ana will also be very pleased! And I may see if I can get a small reward together... But I cannot promise anything. So does that mean that you'll look for her then?`,
    ],
    leadTo(promises),
];
const willLook = (): DialogueTree => [
    player => [Mood.neutral, LOOK],
    irena => [
        Mood.sad,
        `That would be very good of you. You would have the gratitude of a very loving mother. Are you sure you want to take on that responsibility?`,
    ],
    leadTo(promises),
];
const weeps: DialogueTree = [
    text => `Irena seems to be very upset and cries as you approach her.`,
    irena => [Mood.sad, `Boo hoo! Oh dear, my only daughter....`],
    options => [
        `What's the matter?`,
        [
            player => [Mood.neutral, `What's the matter?`],
            irena => [
                Mood.sad,
                `Oh dear... my daughter, Ana, has gone missing in the desert. I fear that she is lost, or perhaps... *sob* even worse.`,
            ],
        ],
        `Cheer up, it might never happen.`,
        [
            player => [Mood.neutral, `Cheer up, it might never happen.`],
            irena => [
                Mood.sad,
                `It may already have happened you thoughtless oaf! My daughter, Ana, could be dead or dying in the desert!`,
            ],
        ],
    ],
    options => [WHEN, [leadTo(whenDidSheGo)], WHAT_FOR, [leadTo(whatFor)], REWARD, [leadTo(isThereReward)]],
];

const WHERE = `Do you know where Ana went?`;
const ANYWHERE = `Is there anywhere around here that she would go?`;
const START = `Where do you think I should start my search?`;
const THANKS = `Okay, thanks.`;
const helps = (): DialogueTree => [
    options => [
        WHERE,
        [
            player => [Mood.neutral, WHERE],
            irena => [
                Mood.sad,
                `I did look for her myself and a little way south. I came across some footprints which may be hers. I'm worried that she may have been caught by some guards and taken to work in that terrible desert mine to the south.`,
            ],
            leadTo(helps),
        ],
        ANYWHERE,
        [
            player => [Mood.neutral, ANYWHERE],
            irena => [
                Mood.sad,
                `I think she may have just gone a little way into the desert. It's unlike her to go too far away. She is an adventurous girl, but she knows how I worry. She wouldn't go too far.`,
            ],
            leadTo(helps),
        ],
        START,
        [
            player => [Mood.neutral, START],
            irena => [
                Mood.sad,
                `I think I saw some of her footprints to the south, you could start there. Hopefully she'll just be over a few sand dunes, but you never know. She may have been taken to that awful desert mining camp or captured by brigands!`,
            ],
            leadTo(helps),
        ],
        THANKS,
        [player => [Mood.neutral, THANKS]],
    ],
];

// --- What she teaches ---

const SKILLS: [answer: string, skill: SkillName][] = [
    [`Fletching.`, 'fletching'],
    [`Agility.`, 'agility'],
    [`Smithing.`, 'smithing'],
    [`Thieving`, 'thieving'],
];
const chooses = (player: Player): DialogueTree => [
    options =>
        SKILLS.flatMap(([answer, skill]) => [
            answer,
            [
                execute(() => {
                    const isFirst = stageOf(player) === Stage.savedAna;
                    if (!isFirst && stageOf(player) !== Stage.firstSkill) {
                        return;
                    }
                    player.skills.addExp(skill, XP);
                    player.sendMessage(`You advance your stat in ${answer.replace('.', '')}.`);
                    if (isFirst) {
                        player.setQuestProgress(QUEST_ID, Stage.firstSkill);
                    } else {
                        update(player, { hasChosen: true });
                    }
                }),
                leadTo(choosesOn),
            ],
        ]),
];
const choosesOn = (player: Player): DialogueTree =>
    stateOf(player).hasChosen
        ? [
              irena => [Mood.happy, `Okay, that's all the skills I can teach you!`],
              execute(() => player.setQuestProgress(QUEST_ID, 'complete')),
          ]
        : [irena => [Mood.happy, `Okay, now choose your second skill.`], leadTo(chooses)];
/** Those who left in the middle of it have still to come: one skill or two. */
const rewards = (player: Player): DialogueTree => {
    if (stateOf(player).hasChosen) {
        return choosesOn(player);
    }
    const left = stageOf(player) === Stage.firstSkill ? 'one' : 'two';
    return [
        irena => [
            Mood.happy,
            `Thank you very much for returning my daughter to me. I'm really very grateful... I would like to reward you for your bravery and daring.`,
        ],
        irena => [Mood.happy, `I can offer you increased knowledge in ${left} of the following areas.`],
        leadTo(chooses),
    ];
};

// --- Ana comes home ---

const HOME = new Position(3304, 3113, 0);
/**
 * Out of the barrel, a key for the player, and she has to go. The one who weeps is gone from that moment, and the one who is glad waves (Old School's
 * page of Ana; "Hi Ana!" recorded, 323 t1435). UNVERIFIED (MF-201 n): the ticks, and that Ana is seen only by who has brought her.
 */
const comesHome = async (player: Player): Promise<void> => {
    if (!holdsAna(player)) {
        return;
    }
    takeExactly(player, [ANA_IN_BARREL, 1]);
    reaches(player, Stage.savedAna);
    await gives(player);
};
const gives = async (player: Player): Promise<void> => {
    const at = freeTileAround(player, player.position, 1, 1) ?? HOME.copy();
    const ana = await activeWorld.spawnNpc(ANA, at, 'SOUTH', 0, player.personalInstance, { respawn: false });
    const forget = player.onLeave(() => ana.exists && ana.despawn());
    try {
        ana.face(player);
        await dialogue(
            [player, { npc: ana, key: 'ana' }],
            [
                ana => [
                    Mood.happy,
                    `Great! Thanks for getting me out of that mine! And that barrel wasn't too bad anyway! Pop by again sometime, I'm sure we'll have a barrel of laughs!`,
                ],
            ],
        );
        if (!carries(player, IRON_KEY)) {
            giveOrDrop(player, { itemId: gameId(IRON_KEY), amount: 1 });
            await dialogue(
                [player, { npc: ana, key: 'ana' }],
                [
                    ana => [
                        Mood.happy,
                        `Oh! I nearly forgot! Here's a key I found in the tunnels. It might be of some use to you, not sure what it opens. Sorry, but I have to go now.`,
                    ],
                    item => [IRON_KEY, `Ana gives you a wrought iron key...`],
                ],
            );
        }
        await onObstacle(player, async () => {
            player.sendMessage('Ana spots Irena and waves...');
            ana.playAnimation(WAVES);
            const irena = nearest(player, [HAPPY_IRENA], 8);
            await activeWorld.ticks(3);
            if (irena) {
                irena.face(ana);
                irena.say('Hi Ana!');
                irena.playAnimation(WAVES);
                ana.pathfinding.walkTo(irena.position.copy(), { pathingSearchRadius: 8 });
            }
            await activeWorld.ticks(3);
        });
    } finally {
        forget();
        if (ana.exists) {
            ana.despawn();
        }
    }
    const irena = nearest(player, [HAPPY_IRENA], 8);
    if (isHere(player) && irena) {
        await dialogue([player, { npc: irena, key: 'irena' }], rewards(player));
    }
};

export const talkToIrena = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const irena = { npc, key: 'irena' };
    if (isDone(player)) {
        player.sendMessage('Irena seems happy now that her daughter has returned home.');
        const heard = await dialogue(
            [player, irena],
            [
                irena => [
                    Mood.neutral,
                    `Thanks so much for returning my daughter to me. I expect that she will go on another trip soon though. She is the adventurous type... a bit like yourself really! Okay, see you around then!`,
                ],
            ],
        );
        if (heard) {
            player.sendMessage('Irena goes back to work.');
        }
        return;
    }
    const stage = stageOf(player);
    if (stage >= Stage.savedAna) {
        await dialogue([player, irena], rewards(player));
    } else if (stage < Stage.started) {
        await dialogue([player, irena], weeps);
    } else if (stateOf(player).isOut && holdsAna(player)) {
        const heard = await dialogue(
            [player, irena, { npc: BOXED_ANA, key: 'ana', name: 'Ana (in a Barrel)' }],
            [
                irena => [Mood.neutral, `Hey, great you've found Ana!`],
                ana => [Mood.neutral, `<col=0000ff>-- You show Irena the barrel with Ana in it. --</col> Hey great, there's my Mum!`],
            ],
        );
        if (heard) {
            await comesHome(player);
        }
    } else {
        await dialogue(
            [player, irena],
            [
                irena => [
                    Mood.sad,
                    `Please bring my daughter back to me. She is most likely lost in the Desert somewhere. I miss her so much... Wahhhhh! *Sob*`,
                ],
                leadTo(helps),
            ],
        );
    }
};
