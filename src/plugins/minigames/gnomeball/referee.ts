import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { isInPlay } from './gnomes';
import { gameOf, holdsBall, isOnPitch, setBall, takeBalls } from './pitch';
import { throwBall } from './throw';

/**
 * The gnome ball referee, who tells the rules and throws the ball in. His words are the OSRS wiki's Transcript:Gnome ball referee
 * (rev 15081182), the first talk recorded too (OSRS 3275, t10268 to t10281); its moods too; the others'
 * Lost City 377's gnomeball_referee.rs2.
 */
const WHISTLE = 'rs:sound/whistle';
const GIVES_BALL = 'rs:sound/gnomeball_referee_gives_ball';
const REF_THROWS = 201;
const CATCHES = { id: 782, delay: 27 };
const FLIGHT = { startHeight: 36, endHeight: 40, delay: 34, slope: 60, length: 21 };

const CHARGE = `You take the ball from me, charge at the gnome defence and try to throw the ball through the net using your ranged skill.`;
const PASSING: DialogueTree = [
    ref => [
        Mood.neutral,
        `You can pass to the green winger gnomes. Then you can make a run and they'll pass back. Otherwise, if you're feeling brave, you can just charge and dodge.`,
    ],
    player => [Mood.neutral, `Sounds easy enough.`],
    ref => [Mood.neutral, `The main aim is to leave with no broken limbs. I think you should be fine.`],
];
const RULES: DialogueTree = [
    player => [Mood.neutral, `Yes please.`],
    ref => [Mood.happy, `It's pretty simple really: ${CHARGE}`],
    ref => [Mood.neutral, `It's a rough game but great fun. It's also great for improving agility.`],
    ...PASSING,
];

const giveBall = async (player: Player, ref: Npc): Promise<void> => {
    ref.say('Peeeeeeeeeep');
    ref.playAnimation(REF_THROWS);
    ref.face(player.position);
    player.face(ref.position);
    player.playSound(WHISTLE);
    player.playSound(GIVES_BALL);
    player.sendMessage('The ref throws the ball into the air.');
    throwBall(ref, player, FLIGHT);
    player.playAnimation(CATCHES);
    await player.delayManager.scriptDelay(0);
    player.sendMessage('You jump up and catch it.');
    await player.delayManager.scriptDelay(0);
    if (isOnPitch(player.position)) {
        setBall(player, true);
    }
};

const play = async (player: Player, ref: Npc): Promise<void> => {
    const game = gameOf(player);
    game.playing = true;
    const participants = [player, { npc: ref, key: 'ref' }];
    if (holdsBall(player)) {
        await dialogue(participants, [ref => [Mood.neutral, `The ball you have in your hand is fine to play with... Game on.`]]);
        return;
    }
    if (takeBalls(player)) {
        game.owed = true;
        const heard = await dialogue(participants, [
            ref => [Mood.neutral, `Ahh I see you have your own ball. We can't play with that; I'll give it back when you leave.`],
        ]);
        if (!heard) {
            return;
        }
    }
    await giveBall(player, ref);
};

export const talkToRef = async ({ player, npc: ref }: NpcInteractionAction): Promise<void> => {
    const game = gameOf(player);
    let plays = false;
    const go = execute(() => (plays = true));
    let tree: DialogueTree;
    if (!game.knows) {
        tree = [
            ref => [Mood.happy, `Hi, welcome to Gnomeball. It's pretty simple really: ${CHARGE}`],
            ref => [Mood.neutral, `It's a rough game but great fun. It's also great for improving agility. So do you fancy a game?`],
            options => [
                `Looks too dangerous for me!`,
                [
                    player => [Mood.neutral, `Looks too dangerous for me!`],
                    ref => [Mood.neutral, `You may be right, we've seen humans die on this field.`],
                ],
                `Okay then, I'll have a go.`,
                [
                    player => [Mood.neutral, `Okay then, I'll have a go.`],
                    ref => [Mood.neutral, `Great stuff! There are few rules to Gnomeball, so it can get a bit rough.`],
                    ...PASSING,
                    execute(() => (game.knows = true)),
                    go,
                ],
            ],
        ];
    } else if (game.playing && (holdsBall(player) || isInPlay(player))) {
        tree = [
            ref => [Mood.neutral, `You have a ball in play. Do you need to hear the rules again?`],
            options => [
                `Yes please.`,
                [...RULES, ...(holdsBall(player) ? [go] : [])],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`], ref => [Mood.neutral, `Okay, good luck.`]],
            ],
        ];
    } else if (game.playing) {
        tree = [ref => [Mood.happy, `Have a new ball!`], go];
    } else {
        tree = [
            ref => [Mood.neutral, `Hi, welcome back to Gnomeball. Would you like to hear the rules again?`],
            options => [
                `Yes please.`,
                [...RULES, go],
                `I just want to play.`,
                [player => [Mood.neutral, `I just want to play.`], ref => [Mood.neutral, `Okay... Let's play GNOMEBALL!`], go],
                `No, I don't want to play.`,
                [player => [Mood.neutral, `No, I don't want to play.`], ref => [Mood.neutral, `Okay, never mind. Maybe next time...`]],
            ],
        ];
    }
    await dialogue([player, { npc: ref, key: 'ref' }], tree);
    if (plays) {
        await play(player, ref);
    }
};
