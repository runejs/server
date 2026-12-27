import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { takeExactly } from '@plugins/travel/fare';
import { Phoenix, REPORT, WEAPON_STORE_KEY, carried, gangsOf, isBlackArm, isPhoenix, owns, setPhoenix } from './stages';

/**
 * Straven, one of the Phoenix Gang's leaders, at the door of their hideout under Varrock (the "VTAM Corporation"):
 * 377's straven.rs2. He sets the player on Jonny the Beard, takes the report and lets them in, and keeps Black Arms
 * out. His lines for Heroes' Quest, which is not built, are left out.
 */
// UNVERIFIED (CQ-34): Lost City 377's shorter lines. A video of 19 November 2007 (iWb7Oj_H8bs, 0:53 to 1:06) has longer ones, but
// with it the curator hands out half certificates, which the 435 cache does not have: the quest was changed after it. A
// video of 2006 would settle it.

/** "Hey! You can't go in there.": the way in, offered to a player Baraek sent. */
export const cantEnter = (player: Player): DialogueTree => {
    const knowsWho: [string, DialogueTree] = [
        `I know who you are!`,
        [
            player => [Mood.sad, `I know who you are!`],
            straven => [Mood.neutral, `I see. Carry on?`],
            player => [
                Mood.sad,
                `This is the headquarters of the Phoenix Gang, the most powerful crime syndicate this city has ever seen!`,
            ],
            straven => [Mood.neutral, `And supposing we were this crime gang, what would you want with us?`],
            options => [
                `I'd like to offer you my services.`,
                [
                    player => [Mood.happy, `I'd like to offer you my services.`],
                    straven => [Mood.neutral, `You mean you'd like to join the Phoenix Gang?`],
                    straven => [Mood.neutral, `Well, the Phoenix Gang doesn't let people join just like that.`],
                    straven => [Mood.neutral, `You can't be too careful, you understand.`],
                    straven => [Mood.neutral, `Generally someone has to prove their loyalty before they can join.`],
                    player => [Mood.quiz, `How would I go about doing that?`],
                    straven => [Mood.neutral, `Let me think... I have an idea.`],
                    straven => [
                        Mood.neutral,
                        `A rival gang of ours, called the Black Arm Gang is supposedly meeting a contact from Port Sarim today. In the Blue Moon Inn`,
                    ],
                    execute(() => setPhoenix(player, Phoenix.spokenStraven)),
                    straven => [
                        Mood.neutral,
                        `by the south entrance to this city. The name of the contact is Jonny the Beard. Kill him and bring back his intelligence report.`,
                    ],
                    player => [Mood.happy, `Ok, I'll get right on it.`],
                ],
                `I want nothing. I was just making sure you were them.`,
                [
                    player => [Mood.happy, `I want nothing. I was just making sure you were them.`],
                    straven => [Mood.neutral, `Well then get lost and stop wasting my time.`],
                ],
            ],
        ],
    ];
    const choices: [string, DialogueTree][] = [
        ...(gangsOf(player).phoenix === Phoenix.spokenBaraek ? [knowsWho] : []),
        [
            `How do I get a job with the VTAM corporation?`,
            [
                player => [Mood.quiz, `How do I get a job with the VTAM corporation?`],
                straven => [
                    Mood.neutral,
                    `Get a copy of the Varrock Herald. If we have any positions right now, they'll be advertised in there.`,
                ],
            ],
        ],
        [`Why not?`, [player => [Mood.quiz, `Why not?`], straven => [Mood.neutral, `Sorry. That's classified information.`]]],
    ];
    return [
        straven => [
            Mood.neutral,
            `Hey! You can't go in there. Only authorised personnel of the VTAM Corporation are allowed beyond this point.`,
        ],
        options => choices.flat(),
    ];
};

/** "How's your little mission going?": the report for the key. */
export const mission = (player: Player): DialogueTree => {
    if (carried(player, REPORT) === 0) {
        return [
            straven => [Mood.neutral, `How's your little mission going?`],
            player => [Mood.sad, `I haven't managed to find the report yet...`],
            straven => [Mood.neutral, `You need to kill Jonny the Beard, who should be in the Blue Moon Inn.`],
        ];
    }
    return [
        straven => [Mood.neutral, `How's your little mission going?`],
        player => [Mood.happy, `I have the intelligence report!`],
        straven => [Mood.neutral, `Let's see it then.`],
        text => `You hand over the report. The man reads the report.`,
        straven => [Mood.neutral, `Yes. Yes, this is very good.`],
        straven => [Mood.happy, `Ok! You can join the Phoenix Gang! I am Straven, one of the gang leaders.`],
        player => [Mood.neutral, `Nice to meet you.`],
        straven => [Mood.neutral, `Take this key.`],
        execute(() => {
            takeExactly(player, [REPORT, 1]);
            setPhoenix(player, Phoenix.joined);
            giveOrDrop(player, { itemId: gameId(WEAPON_STORE_KEY), amount: 1 });
        }),
        item => [WEAPON_STORE_KEY, `Straven hands you a key.`],
        straven => [Mood.neutral, `This key will give you access to our weapons supply depot round the front of this building.`],
    ];
};

export const blackArmDog: DialogueTree = [straven => [Mood.neutral, `You stay away from here! Black Arm dog!`]];

/** A fellow gang member: a spare key for one who lost theirs, else the gang's talk. */
const gangMember = (player: Player): DialogueTree => {
    // 377's inv_total(inv) and ~obj_gettotal: carried, banked or worn
    if (!owns(player, WEAPON_STORE_KEY)) {
        return [
            straven => [Mood.neutral, `Greetings fellow gang member.`],
            player => [Mood.sad, `I'm afraid I've lost the key you gave me...`],
            straven => [
                Mood.neutral,
                `You really need to be more careful. We don't want that key falling into the wrong hands. Ah well... Have this spare. Don't lose THIS one.`,
            ],
            execute(() => giveOrDrop(player, { itemId: gameId(WEAPON_STORE_KEY), amount: 1 })),
            item => [WEAPON_STORE_KEY, `Straven hands you a key.`],
        ];
    }
    return [
        straven => [Mood.neutral, `Greetings fellow gang member.`],
        options => [
            `I've heard you've got some cool treasures in this place...`,
            [
                player => [Mood.neutral, `I've heard you've got some cool treasures in this place...`],
                straven => [
                    Mood.happy,
                    `Oh yeah, we've all stolen some stuff in our time. Those candlesticks down here, for example, were quite a challenge to get out of the palace.`,
                ],
                player => [Mood.quiz, `And the shield of Arrav? I heard you got that!`],
                straven => [
                    Mood.shock,
                    `Woah... that's a blast from the past! We stole that years and years ago! We don't even have all the shield anymore.`,
                ],
                straven => [
                    Mood.neutral,
                    `About five years ago we had a massive fight in our gang and the shield got broken in half during that fight.`,
                ],
                straven => [
                    Mood.neutral,
                    `Shortly after the fight some gang members decided they didn't want to be part of our gang anymore. So they split off to form their own gang.`,
                ],
                straven => [Mood.angry, `The Black Arm Gang.`],
                straven => [
                    Mood.neutral,
                    `On their way out they looted what treasures they could from us - which included one of the halves of the shield. We've been rivals with the Black Arms ever since.`,
                ],
            ],
            `Any suggestions for where I can go thieving?`,
            [
                player => [Mood.quiz, `Any suggestions for where I can go thieving?`],
                straven => [Mood.neutral, `You can always try the marketplace in Ardougne. LOTS of opportunity there!`],
            ],
            `Where's the Black Arm Gang hideout?`,
            [
                player => [Mood.happy, `Where's the Black Arm Gang hideout? I wanna go sabotage 'em!`],
                straven => [Mood.neutral, `That would be a little tricky; their security is pretty good.`],
                straven => [Mood.neutral, `Not as good as ours, obviously.`],
                straven => [Mood.neutral, `But still good.`],
                straven => [
                    Mood.neutral,
                    `If you really want to go there, it's in the alleyway to the west as you come in the south gate.`,
                ],
                straven => [
                    Mood.neutral,
                    `One of our operatives is often near the alley, a red haired tramp. He may be able to give you some ideas.`,
                ],
                player => [Mood.happy, `Thanks for the help!`],
            ],
        ],
    ];
};

export const talkWithStraven = (player: Player, npc: Npc, tree: DialogueTree): Promise<boolean> =>
    dialogue([player, { npc, key: 'straven' }], tree);

export const talkToStraven: npcInteractionActionHandler = async ({ player, npc }) => {
    if (isPhoenix(player)) {
        await talkWithStraven(player, npc, gangMember(player));
    } else if (isBlackArm(player)) {
        await talkWithStraven(player, npc, blackArmDog);
    } else if (gangsOf(player).phoenix === Phoenix.spokenStraven) {
        await talkWithStraven(player, npc, mission(player));
    } else {
        await talkWithStraven(player, npc, [player => [Mood.quiz, `What's through that door?`], ...cantEnter(player)]);
    }
};

/** The report handed to him: the mission's end, or a second copy he has no use for. */
export const reportOnStraven: itemOnNpcActionHandler = async ({ player, npc }) => {
    const { phoenix } = gangsOf(player);
    if (phoenix === Phoenix.spokenStraven) {
        // 377 asks nothing of a Black Arm here, though its talk and its door turn them away
        await talkWithStraven(player, npc, isBlackArm(player) ? blackArmDog : mission(player));
    } else if (phoenix >= Phoenix.joined) {
        await talkWithStraven(player, npc, [
            straven => [Mood.quiz, `You've already given me that intelligence report! Why are you offering me another copy of it?`],
        ]);
    } else {
        player.sendMessage('Nothing interesting happens.');
    }
};
