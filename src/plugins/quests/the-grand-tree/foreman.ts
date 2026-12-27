import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { onObstacle, pDelay, tick } from '@plugins/skills/agility/obstacles';
import { walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import { comesFor, goesTo, nearestTo } from './people';
import { FLAT, FOREMAN, ORDER, Stage, goesFrom, owns, stageOf } from './stages';

/** The foreman of the shipyard, whose office is west of the docks: foreman.rs2. UNVERIFIED (CQ-119). */
const WEST_OF_DOCKS = 2976;
const OFF_THE_DOCK = new Position(2989, 3048, 0);
const AT_OFFICE = new Position(2955, 3033, 0);
const HE_COMES_IN = new Position(2954, 3032, 0);
const HIS_PLACE = new Position(2954, 3024, 0);
const BEFORE_HIM = new Position(2954, 3025, 0);
const STAYS = 200;

const wantsOrder = (player: Player): boolean => {
    const stage = stageOf(player);
    return (stage === Stage.outOfPrison || stage === Stage.hasOrder) && !owns(player, ORDER);
};

type SetsUpon = () => void;
const isWrong = (setsUpon: SetsUpon, ...tree: DialogueTree): DialogueTree => [...tree, execute(setsUpon)];

const isTrusted = (player: Player): DialogueTree =>
    [
        foreman => [Mood.neutral, `Well, well, you do know Glough. Sorry for the interrogation but I'm sure you understand.`],
        player => [Mood.neutral, `Of course, security is paramount.`],
        foreman => [Mood.neutral, `As you can see things are going well.`],
        player => [Mood.neutral, `Indeed.`],
        foreman => [
            Mood.neutral,
            `When I was asked to build a fleet large enough to invade Port Sarim and carry 300 gnome troops I said: 'If anyone can, I can.'`,
        ],
        player => [Mood.neutral, `That's a lot of troops!`],
        foreman => [Mood.neutral, `True but if the gnomes are really going to take over RuneScape they'll need at least that.`],
        player => [Mood.quiz, `Take over?`],
        foreman => [
            Mood.neutral,
            `Of course, why else would Glough want 30 battleships? Between you and me I don't think he stands a chance.`,
        ],
        player => [Mood.quiz, `No?`],
        foreman => [
            Mood.neutral,
            `I mean, for the kind of battleships Glough's ordered I'll need tons and tons of lumber! Still, if he says he can supply the wood I'm sure he can! Anyway, here's the order for the lumber.`,
        ],
        ...(player.inventory.hasSpace()
            ? [
                  execute(() => {
                      goesFrom(player, Stage.outOfPrison, Stage.hasOrder);
                      giveOrDrop(player, { itemId: gameId(ORDER), amount: 1 });
                  }),
                  item => [ORDER, `The foreman has given you the lumber order.`, FLAT],
                  player => [Mood.neutral, `OK. I'll head off and give this order to Glough.`],
              ]
            : [foreman => [Mood.neutral, `It seems you can't carry anymore. Come back when you have some space.`]]),
    ] as DialogueTree;

const asksOfGirlfriend = (player: Player, setsUpon: SetsUpon): DialogueTree => [
    foreman => [Mood.neutral, `OK. Just one more. What's the name of his new girlfriend?`],
    options => [
        `Anita.`,
        [player => [Mood.neutral, `Anita.`], leadTo(isTrusted)],
        `Alia.`,
        isWrong(
            setsUpon,
            player => [Mood.neutral, `Alia.`],
            foreman => [Mood.angry, `You almost had me fooled!`],
        ),
        `Elena.`,
        isWrong(
            setsUpon,
            player => [Mood.neutral, `Elena.`],
            foreman => [Mood.angry, `You almost had me fooled!`],
        ),
    ],
];
const WRONG_DISH = `Our survey said.... Bzzzzzz! Wrong answer!`;
const asksOfDish = (player: Player, setsUpon: SetsUpon): DialogueTree => [
    foreman => [Mood.happy, `Right answer. I have to watch for imposters.`],
    foreman => [Mood.quiz, `What's Glough's favourite dish?`],
    options => [
        `He loves tangled toads legs.`,
        isWrong(
            setsUpon,
            player => [Mood.neutral, `He loves tangled toads legs.`],
            foreman => [Mood.neutral, WRONG_DISH],
        ),
        `He loves worm holes.`,
        [player => [Mood.neutral, `He loves worm holes.`], ...asksOfGirlfriend(player, setsUpon)],
        `He loves choc bombs.`,
        isWrong(
            setsUpon,
            player => [Mood.neutral, `He loves choc bombs.`],
            foreman => [Mood.neutral, WRONG_DISH],
        ),
    ],
];
const DIED = `Really? That's odd, considering she died last year.`;
const asksWhy = (player: Player, setsUpon: SetsUpon): DialogueTree => [
    foreman => [Mood.neutral, `Tell me again why you're here.`],
    player => [Mood.confused, `Er...Glough sent me?`],
    foreman => [Mood.quiz, `By the way how is Glough? Still with his wife?`],
    options => [
        `Yes, they're getting on great.`,
        isWrong(
            setsUpon,
            player => [Mood.happy, `Yes, they're getting on great.`],
            foreman => [Mood.quiz, DIED],
        ),
        `Always arguing as usual!`,
        isWrong(
            setsUpon,
            player => [Mood.happy, `Always arguing as usual!`],
            foreman => [Mood.quiz, DIED],
        ),
        `Sadly his wife is no longer with us!`,
        [player => [Mood.sad, `Sadly his wife is no longer with us!`], ...asksOfDish(player, setsUpon)],
    ],
];

const questions = async (player: Player, foreman: Npc): Promise<void> => {
    let isAngered = false;
    const isOver = await dialogue(
        [player, { npc: foreman, key: 'foreman' }],
        asksWhy(player, () => (isAngered = true)),
    );
    if (isOver && isAngered) {
        foreman.say('Die imposter!');
        turnOn(foreman, player);
    }
};

/** Off the dock with him, and there. */
const goesToOffice = async (player: Player, foreman: Npc): Promise<Npc | null> => {
    let inOffice: Npc | null = null;
    await onObstacle(player, async () => {
        try {
            await tick();
            void goesTo(foreman, OFF_THE_DOCK);
            await pDelay(1);
            await walkUpTo(player, OFF_THE_DOCK, 3);
        } finally {
            foreman.resumeWandering();
        }
        player.teleport(AT_OFFICE.copy());
        inOffice = nearestTo(AT_OFFICE, player, FOREMAN, 10) ?? (await comesFor(player, FOREMAN, HE_COMES_IN, 'SOUTH', STAYS));
        void goesTo(inOffice, HIS_PLACE);
        await pDelay(1);
        await walkUpTo(player, BEFORE_HIM);
        await tick();
    });
    return player.inWorld ? inOffice : null;
};

export const talkToForeman = async ({ player, npc: foreman }: NpcInteractionAction): Promise<void> => {
    if (!wantsOrder(player)) {
        await dialogue([player], [text => `The foreman is too busy to talk.`]);
        return;
    }
    if (foreman.position.x <= WEST_OF_DOCKS) {
        await questions(player, foreman);
        return;
    }
    const isAskedIn = await dialogue(
        [player, { npc: foreman, key: 'foreman' }],
        [
            player => [Mood.neutral, `Hello, are you in charge?`],
            foreman => [Mood.quiz, `That's right, and you are...?`],
            player => [Mood.neutral, `Glough sent me to check on how you are doing.`],
            foreman => [Mood.quiz, `Right. Glough sent a human?`],
            player => [Mood.neutral, `His gnomes are busy.`],
            foreman => [Mood.neutral, `Hmm...in that case we'd better go to my office.`],
            foreman => [Mood.neutral, `Follow me.`],
        ],
    );
    const inOffice = isAskedIn ? await goesToOffice(player, foreman) : null;
    if (inOffice?.exists) {
        await questions(player, inOffice);
    }
};

const LIES_FOR = 200;
export const foremanIsKilled: npcDeathActionHandler = ({ npc, killer }) => {
    if (!killer || !isPlayer(killer) || !wantsOrder(killer)) {
        return;
    }
    goesFrom(killer, Stage.outOfPrison, Stage.hasOrder);
    killer.sendMessage('The foreman drops a piece of paper as he dies.');
    npc.instance.spawnWorldItem({ itemId: gameId(ORDER), amount: 1 }, npc.position.copy(), { owner: killer, expires: LIES_FOR });
};
