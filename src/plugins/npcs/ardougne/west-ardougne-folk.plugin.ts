import type { NpcInteractionAction, npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, leadTo } from '@engine/world/actor/dialogue';
import type { Position } from '@engine/world/position';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { CATS_FOR_SALE, aboutCats, sellsCat } from '../cats/selling';

/**
 * West Ardougne's townsfolk who talk the same to everyone, by the plan's order, the moods from Lost City 377's scripts:
 *
 * - The children (355, 356): Transcript:Child (rev 15031484) = child.rs2. The transcript's other line, to a player in
 *   full mourner gear, is not in Lost City's script and the gear it means is not spelled out: needs-source.
 * - The priest (358): no transcript, so priest.rs2.
 * - Carla: Transcript:Carla (rev 15031553), before Song of the Elves, = carla.rs2.
 * - The mourners in brown (347, 348): no transcript, so mourner.rs2's "Stand back citizen, do not approach me."
 * - The mourners in black (717), at the plague house (719) and their head (716): mourner.rs2 again, as they talk before
 *   Plague City; a mourner outside the walls warns of the plague instead.
 * - The mourners in their headquarters (369, 371): mourner.rs2, as before Biohazard. One sets upon whoever is not
 *   dressed as a doctor; to a doctor's gown he talks of a stew that nobody has poisoned yet, as in Lost City.
 * - The mourner by Edmond's house in East Ardougne (718): Plague City's mourner.rs2, as before the quest.
 * - The civilians (785, 786, 787): Transcript:Civilian (rev 14965417) = civilian.rs2. Selling them a cat: selling.ts,
 *   with the cats.
 * - The clerk (713): Transcript:Clerk (rev 15094857), before Plague City, = clerk.rs2.
 * - Nurse Sarah (373): Transcript:Nurse Sarah (rev 15031673), standard dialogue, = nurse_sarah.rs2.
 * - The training camp guard (344): no transcript (Transcript:Guard is Falador's), so Lost City 377's
 *   combat_training_camp.rs2, which differs from 289's.
 */
const say =
    (tree: DialogueTree, key: string): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        await dialogue([player, { npc, key }], tree);
    };

const CHILD: DialogueTree = [player => [Mood.neutral, `Hello there.`], child => [Mood.neutral, `I'm not allowed to speak with strangers.`]];

const PRIEST: DialogueTree = [
    player => [Mood.neutral, `Hello there.`],
    priest => [Mood.sad, `I wish there was more I could do for these people.`],
];

const CARLA: DialogueTree = [
    player => [Mood.happy, `Hello.`],
    carla => [Mood.sad, `Oh, hello.`],
    player => [Mood.quiz, `You seem upset... What's wrong?`],
    carla => [Mood.sad, `My son fell ill with the plague...`],
    player => [Mood.sad, `That's awful, I'm sorry.`],
    carla => [Mood.sad, `It would be easier to cope with if I could have spent his last few days with him.`],
    player => [Mood.quiz, `Why didn't you?`],
    carla => [
        Mood.sad,
        `Those mourners came and whisked him away. He didn't even seem that ill, I thought it was a common cold... But the mourners said that he was infected and had to be taken away.`,
    ],
    carla => [Mood.sad, `Two days later the mourners returned and told me he had died.`],
    player => [Mood.sad, `Again, I'm sorry. Life can be harsh.`],
    options => [
        `Where did the plague come from?`,
        [
            player => [Mood.quiz, `Where did the plague come from?`],
            carla => [
                Mood.angry,
                `It's down to King Tyras. He and his men brought the plague here from the west, and then left us to suffer. One day he'll pay for what he's done!`,
            ],
        ],
        `Have there been many victims of the plague?`,
        [
            player => [Mood.quiz, `Have there been many victims of the plague?`],
            carla => [
                Mood.sad,
                `You could say that... I've heard reports that half of West Ardougne is infected! Many have lost friends and family...`,
            ],
            player => [Mood.quiz, `It sounds an awful way to live.`],
            carla => [
                Mood.sad,
                `People are very depressed and scared. I've never met anyone fully infected though. I suppose we should be grateful to the mourners for that.`,
            ],
        ],
        `I hope things get easier for you.`,
        [player => [Mood.sad, `I hope things get easier for you.`], carla => [Mood.sad, `Me too...`]],
    ],
];

/** The town within its walls, by Lost City's ardougne_west.dbrow. */
const inWestArdougne = ({ x, y }: Position): boolean =>
    (x >= 2432 && x <= 2557 && y >= 3264 && y <= 3327) || (x >= 2463 && x <= 2557 && y >= 3328 && y <= 3335);

const ABOUT_MOURNERS: unknown[] = [
    `So what's a mourner?`,
    [
        player => [Mood.quiz, `So what's a mourner?`],
        mourner => [
            Mood.neutral,
            `We're working for King Lathas of East Ardougne. He has tasked us with containing the accursed plague sweeping West Ardougne.`,
        ],
        mourner => [
            Mood.neutral,
            `We also do our best to ease these people's suffering. We're nicknamed mourners because we spend a lot of time at plague victim funerals, no one else is allowed to risk attending.`,
        ],
        mourner => [Mood.neutral, `It's a demanding job, and we get little thanks from the people here.`],
    ],
    `I haven't got the plague though...`,
    [
        player => [Mood.angry, `I haven't got the plague though...`],
        mourner => [
            Mood.neutral,
            `Can't risk you being a carrier. That protective clothing you have isn't regulation issue. It won't meet safety standards.`,
        ],
    ],
    `I'm looking for a woman named Elena.`,
    [
        player => [Mood.neutral, `I'm looking for a woman named Elena.`],
        mourner => [Mood.neutral, `Ah yes, I've heard of her. A healer I believe. She must be mad coming over here voluntarily.`],
        mourner => [Mood.neutral, `I hear rumours she has probably caught the plague now. Very tragic, a stupid waste of life.`],
    ],
];

const MOURNER_INSIDE: DialogueTree = [
    mourner => [
        Mood.confused,
        `Hmmm, how did you get over here? You're not one of this rabble. Ah well, you'll have to stay. Can't risk you going back now.`,
    ],
    options => ABOUT_MOURNERS,
];

const MOURNER_OUTSIDE: DialogueTree = [
    player => [Mood.happy, `Hi.`],
    mourner => [Mood.quiz, `What are you up to?`],
    player => [Mood.neutral, `Just sight-seeing.`],
    mourner => [Mood.shock, `This is no place for sight-seeing. Don't you know there's been a plague outbreak?`],
    player => [Mood.neutral, `Yes, I had heard.`],
    mourner => [Mood.neutral, `Then I suggest you leave as soon as you can.`],
    options => [
        `What brought the plague to Ardougne?`,
        [
            player => [Mood.quiz, `What brought the plague to Ardougne?`],
            mourner => [
                Mood.neutral,
                `It's all down to King Tyras of West Ardougne. It started came back from one of his visits to the lands west of here.`,
            ],
            mourner => [Mood.neutral, `Some of his men must have unknowingly caught it out there and brought it back with them.`],
            player => [Mood.quiz, `Does he know how bad the situation is now?`],
            mourner => [Mood.angry, `If he did he wouldn't care. I believe he wants his people to suffer, he's an evil man.`],
            player => [Mood.shock, `Isn't that treason?`],
            mourner => [Mood.angry, `He's not my king.`],
        ],
        `What are the symptoms of the plague?`,
        [
            player => [Mood.quiz, `What are the symptoms of the plague?`],
            mourner => [
                Mood.neutral,
                `The first signs are typical flu symptoms. These tend to be followed by severe nightmares, horrifying hallucinations which drive many to madness.`,
            ],
            player => [Mood.shock, `Sounds nasty.`],
            mourner => [
                Mood.sad,
                `It gets worse. Next the victim's blood changes into a thick black tar-like liquid, at this point they're past help.`,
            ],
            mourner => [
                Mood.sad,
                `Their skin is cold to the touch, the victim is now brain dead. Their body however lives on driven by the virus, roaming like a zombie, spreading itself further wherever possible.`,
            ],
            player => [Mood.shock, `I think I've heard enough.`],
        ],
        `Thanks for the advice.`,
        [player => [Mood.neutral, `Thanks for the advice.`]],
    ],
];

const talkToMourner: npcInteractionActionHandler = ({ player, npc }) =>
    say(inWestArdougne(player.position) ? MOURNER_INSIDE : MOURNER_OUTSIDE, 'mourner')({ player, npc } as NpcInteractionAction);

const MOURNER_BY_EDMONDS: DialogueTree = [
    player => [Mood.happy, `Hello there.`],
    mourner => [Mood.quiz, `Do you have a problem traveller?`],
    player => [Mood.happy, `No, I just wondered why you're wearing that outfit... Is it fancy dress?`],
    mourner => [Mood.shock, `No! It's for protection.`],
    player => [Mood.quiz, `Protection from what?`],
    mourner => [Mood.neutral, `The plague of course...`],
];

const HEAD_MOURNER: DialogueTree = [
    mourner => [
        Mood.neutral,
        `How did you get into West Ardougne? Ah well you'll have to stay, can't risk you spreading the plague outside.`,
    ],
    options => ABOUT_MOURNERS,
];

const DOCTORS_GOWN = 'rs:doctors_gown';

const talkToSickMourner: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'mourner' }];
    if (player.isItemEquipped(DOCTORS_GOWN)) {
        await dialogue(participants, [
            player => [Mood.neutral, `Hello there.`],
            mourner => [Mood.sad, `Hello Doc, I feel terrible.\nI think it was the stew.`],
            player => [Mood.neutral, `Be more careful with your ingredients next time.`],
        ]);
        return;
    }
    await dialogue(participants, [mourner => [Mood.angry, `How did you get in here?\nThis is a restricted area!`]]);
    turnOn(npc, player);
};

const CIVILIANS: Record<string, DialogueTree> = {
    'rs:civilian': [
        player => [Mood.happy, `Hello there.`],
        civilian => [Mood.neutral, `Oh hello, I'm sorry, I'm a bit worn out.`],
        player => [Mood.neutral, `Busy day?`],
        civilian => [
            Mood.neutral,
            `Oh, It's those mice! They're everywhere! What I really need is a cat. But they're hard to come by nowadays.`,
        ],
        leadTo(aboutCats),
    ],
    'rs:civilian:786': [
        player => [Mood.happy, `Hi there.`],
        civilian => [Mood.happy, `Good day to you traveller.`],
        player => [Mood.neutral, `What are you up to?`],
        civilian => [Mood.bored, `Chasing mice as usual! It's all I seem to do nowadays.`],
        player => [Mood.neutral, `You must waste a lot of time?`],
        civilian => [Mood.neutral, `Yes, but what can you do? It's not like there's many cats around here!`],
        leadTo(aboutCats),
    ],
    'rs:civilian:787': [
        player => [Mood.happy, `Hello there.`],
        civilian => [Mood.neutral, `I'm a bit busy to talk right now, sorry.`],
        player => [Mood.neutral, `Why? What are you doing?`],
        civilian => [Mood.angry, `Trying to kill these mice! What I really need is a cat!`],
        leadTo(aboutCats),
    ],
};

const CLERK: DialogueTree = [
    clerk => [Mood.neutral, `Hello, welcome to the Civic Office of West Ardougne. How can I help you?`],
    options => [
        `Who is through that door?`,
        [
            player => [Mood.quiz, `Who is through that door?`],
            clerk => [Mood.neutral, `The city warder Bravek is in there.`],
            player => [Mood.quiz, `Can I go in?`],
            clerk => [Mood.neutral, `He has asked not to be disturbed.`],
        ],
        `I'm just looking thanks.`,
        [player => [Mood.neutral, `I'm just looking thanks.`]],
    ],
];

const NURSE: DialogueTree = [
    player => [Mood.happy, `Hello there.`],
    nurse => [Mood.happy, `Hello my dear, how are you feeling?`],
    player => [Mood.happy, `I'm okay thanks.`],
    nurse => [Mood.happy, `Well in that case I'd better get back to work. Take care.`],
    player => [Mood.happy, `You too.`],
];

const MOURNER: DialogueTree = [mourner => [Mood.neutral, `Stand back citizen, do not approach me.`]];

const CAMP_GUARD: DialogueTree = [player => [Mood.happy, `Hello there.`], guard => [Mood.angry, `What do you want - leave us be!`]];

const answers = (npcs: string | string[], handler: npcInteractionActionHandler) => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    priority: -20,
    mayPass: true,
    walkTo: true,
    handler,
});
const hook = (npcs: string | string[], tree: DialogueTree, key: string) => answers(npcs, say(tree, key));

export default {
    pluginId: 'rs:west_ardougne_folk',
    hooks: [
        hook(['rs:child', 'rs:child:356'], CHILD, 'child'),
        hook('rs:priest:358', PRIEST, 'priest'),
        hook('rs:carla', CARLA, 'carla'),
        hook(['rs:mourner', 'rs:mourner:348'], MOURNER, 'mourner'),
        hook('rs:guard:4', CAMP_GUARD, 'guard'),
        answers(['rs:mourner:717', 'rs:mourner:719'], talkToMourner),
        hook('rs:mourner:718', MOURNER_BY_EDMONDS, 'mourner'),
        hook('rs:head_mourner', HEAD_MOURNER, 'mourner'),
        answers('rs:mourner:369', talkToSickMourner),
        answers('rs:mourner:371', ({ player }) => player.sendMessage(`The mourner doesn't feel like talking.`)),
        ...Object.entries(CIVILIANS).map(([civilian, tree]) => hook(civilian, tree, 'civilian')),
        { type: 'item_on_npc', npcs: Object.keys(CIVILIANS), itemIds: CATS_FOR_SALE, walkTo: true, handler: sellsCat },
        hook('rs:clerk', CLERK, 'clerk'),
        hook('rs:nurse_sarah', NURSE, 'nurse'),
    ],
};
