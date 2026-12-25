import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { npcDyingActionHandler } from '@engine/action/pipe/npc-dying.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { hitpointsOf, maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { canAffordSkillcape, hasRoomForSkillcape, isMaster, sellSkillcape } from '@plugins/items/capes/skillcape-sale';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import {
    type PlayerSlayerTask,
    SLAYER_KEY,
    bestMaster,
    countsFor,
    currentTask,
    eligibleFor,
    masterByNpc,
    masterTakes,
    pickAssignment,
    slayerMaster,
    slayerMasterIds,
    slayerNpcKeys,
    slayerTask,
    taskTitle,
    turaelReplaces,
} from './slayer';

/**
 * The Slayer masters, their tasks and the enchanted gem, as of late 2006. The first meeting is recorded from "Who are
 * you?" to the gem (OSRS 1104), words and faces, and so are the opening, a new task and Turael's offer of an easier one
 * (OSRS 1445). The rest is the OSRS and RuneScape wikis' transcripts of the masters, less what came later (points,
 * streaks, the count in "You're still hunting", 18 Feb 2016), with the faces of Lost City 377's skill_slayer, which the
 * recordings bear out in every line they share but Turael's offer.
 *
 * UNVERIFIED (SL-5): the lines no recording has: the refusal, the better master, the trade line and the gem's. Where the
 * transcripts and Lost City differ in a word the transcripts win, but in the gem's greeting, where the RuneScape wiki has
 * a comma that page also adds to a line recorded without it. A video of 2006 would settle them.
 */
const ENCHANTED_GEM = 'rs:enchanted_gem';
/** Every master sells the same Slayer equipment (data/config/shops/slayer). */
const SHOP = 'rs:slayer_equipment';
const COMPLETED_JINGLE = 'rs:advance_slayer';
/** The masters who send a strong player on to a better one; Chaeldar and Duradel do not. */
const SUGGESTING = ['turael', 'mazchna', 'vannaka'];

type Say = (tree: DialogueTree) => Promise<boolean>;

const nameOf = (masterId: string): string => masterId.charAt(0).toUpperCase() + masterId.slice(1);

const bestFor = (player: Player): string => bestMaster(player.skills.getCombatLevel(), player.skills.getLevel(Skill.SLAYER));

/** Lines, then a menu: what was chosen, or undefined when the player walked off. */
const choose = async <T>(say: Say, lines: DialogueTree, choices: [text: string, value: T][]): Promise<T | undefined> => {
    let chosen: T | undefined;
    await say([...lines, options => choices.flatMap(([text, value]) => [text, [execute(() => (chosen = value))]])]);
    return chosen;
};

/** Sets the player a new task from this master's list. */
const setTask = (player: Player, masterId: string): PlayerSlayerTask => {
    const picked = pickAssignment(eligibleFor(player, slayerMaster(masterId)!), randomBetween);
    if (!picked) {
        throw new Error(`${masterId} has no Slayer task for ${player.username}`);
    }
    const task: PlayerSlayerTask = { task: picked.task, remaining: picked.amount, master: masterId };
    player.savedMetadata[SLAYER_KEY] = task;
    return task;
};

const quota = (task: PlayerSlayerTask): string => `${task.remaining} ${taskTitle(slayerTask(task.task)!)}`;

/** The master's words on a new task, then a tip for it or a farewell. */
const sendOff = async (say: Say, task: PlayerSlayerTask, lines: DialogueTree): Promise<void> => {
    const wantsTip = await choose(say, lines, [
        ['Got any tips for me?', true],
        ['Okay, great!', false],
    ]);
    if (wantsTip) {
        await say([
            player => [Mood.quiz, 'Got any tips for me?'],
            master => [Mood.neutral, slayerTask(task.task)!.tip],
            player => [Mood.happy, 'Great, thanks!'],
        ]);
    } else if (wantsTip === false) {
        await say([
            player => [Mood.happy, 'Okay, great!'],
            master => [Mood.happy, "Good luck! Don't forget to come back when you need a new assignment."],
        ]);
    }
};

const takenOnBy = (player: Player, masterId: string): boolean =>
    masterTakes(slayerMaster(masterId)!, player.skills.getCombatLevel(), player.skills.getLevel(Skill.SLAYER));

const refusal = (player: Player): DialogueTree => {
    const best = bestFor(player);
    return [
        master => [
            Mood.sad,
            `Sorry, but you're not strong enough to be taught by me. Your best trainer would be ${nameOf(best)} ${slayerMaster(best)!.where}.`,
        ],
    ];
};

/** The first meeting: what a slayer is, a first task, and the one free gem. */
const introduce = async (player: Player, masterId: string, say: Say): Promise<void> => {
    const asks = await choose(
        say,
        [player => [Mood.quiz, 'Who are you?'], master => [Mood.happy, "I'm one of the elite Slayer Masters."]],
        [
            ["What's a slayer?", true],
            ['Never heard of you...', false],
        ],
    );
    if (asks === undefined) {
        return;
    }
    const answer: DialogueTree = asks
        ? [
              player => [Mood.quiz, "What's a slayer?"],
              master => [Mood.confused, 'Oh dear, what do they teach you in school?'],
              player => [Mood.sad, 'Well... er...'],
              master => [
                  Mood.happy,
                  "I suppose I'll have to educate you then. A slayer is someone who is trained to fight specific creatures. They know these creatures' every weakness and strength. As you can guess it makes killing them a lot easier.",
              ],
          ]
        : [
              player => [Mood.confused, 'Never heard of you...'],
              master => [Mood.shifty, "That's because my foe never lives to tell of me. We slayers are a dangerous bunch."],
          ];
    const wantsTeaching = await choose(say, answer, [
        ['Wow, can you teach me?', true],
        ['Sounds useless to me.', false],
    ]);
    if (wantsTeaching === undefined) {
        return;
    }
    if (!wantsTeaching) {
        await say([player => [Mood.neutral, 'Sounds useless to me.'], master => [Mood.angry, 'Suit yourself.']]);
        return;
    }
    if (!takenOnBy(player, masterId)) {
        await say([player => [Mood.happy, 'Wow, can you teach me?'], ...refusal(player)]);
        return;
    }
    const agreed = await say([
        player => [Mood.happy, 'Wow, can you teach me?'],
        master => [Mood.shifty, "Hmmm well I'm not so sure..."],
        player => [Mood.shock, 'Pleeeaasssse!'],
        master => [Mood.happy, "Oh okay then, you twisted my arm. You'll have to train against specific groups of creatures."],
        player => [Mood.quiz, "Okay, what's first?"],
    ]);
    if (!agreed) {
        return;
    }
    const task = setTask(player, masterId);
    giveOrDrop(player, { itemId: gameId(ENCHANTED_GEM), amount: 1 });
    await sendOff(say, task, [
        master => [
            Mood.neutral,
            `We'll start you off hunting ${slayerTask(task.task)!.name}, you'll need to kill ${task.remaining} of them.`,
        ],
        master => [
            Mood.neutral,
            "You'll also need this enchanted gem, it allows Slayer Masters like myself to contact you and update you on your progress. Don't worry if you lose it, you can buy another from any Slayer Master.",
        ],
    ]);
};

/** Another assignment: refused to the weak, put off while one runs (Turael may offer an easier one), or a new one. */
const reassign = async (player: Player, masterId: string, say: Say): Promise<void> => {
    const asking: DialogueTree = [player => [Mood.neutral, 'I need another assignment.']];
    if (!takenOnBy(player, masterId)) {
        await say([...asking, ...refusal(player)]);
        return;
    }

    const running = currentTask(player);
    if (running) {
        const hunting = slayerTask(running.task)?.name ?? running.task;
        if (masterId !== 'turael' || !turaelReplaces(running.task)) {
            await say([...asking, master => [Mood.confused, `You're still hunting ${hunting}; come back when you've finished your task.`]]);
            return;
        }
        const easier = await choose(
            say,
            [
                ...asking,
                master => [
                    Mood.confused,
                    `You're still hunting ${hunting}, although it's a tougher assignment than I'd normally give... I guess I could give you a new assignment, if you'd like.`,
                ],
            ],
            [
                ['Yes, please.', true],
                ['No, thanks.', false],
            ],
        );
        if (easier === false) {
            await say([player => [Mood.neutral, 'No, thanks.']]);
        } else if (easier && (await say([player => [Mood.happy, 'Yes, please.']]))) {
            // Recorded (OSRS 1445): without the praise a finished task earns
            const task = setTask(player, masterId);
            await sendOff(say, task, [master => [Mood.happy, `Your new task is to kill ${quota(task)}.`]]);
        }
        return;
    }

    const best = bestFor(player);
    if (SUGGESTING.includes(masterId) && best !== masterId) {
        const stay = `No that's okay, I'll take a task from you.`;
        const go = `Oh okay then, I'll go talk to ${nameOf(best)}.`;
        const stays = await choose(
            say,
            [
                ...asking,
                master => [
                    Mood.confused,
                    `You're actually very strong, are you sure you don't want ${nameOf(best)} ${slayerMaster(best)!.where} to assign you a task?`,
                ],
            ],
            [
                [stay, true],
                [go, false],
            ],
        );
        if (stays === undefined || !(await say([player => [Mood.neutral, stays ? stay : go]])) || !stays) {
            return;
        }
    } else if (!(await say(asking))) {
        return;
    }
    const task = setTask(player, masterId);
    await sendOff(say, task, [master => [Mood.happy, `Excellent, you're doing great. Your new task is to kill ${quota(task)}.`]]);
};

/**
 * Duradel's Skillcape of Slayer, sold from 18 October 2006. UNVERIFIED (SL-11): the words are OSRS's (Transcript:Duradel)
 * less those on the cape's perk, which came later, and the faces are neutral. A 2006 video of the sale would settle them.
 */
const sellCape = async (player: Player, say: Say): Promise<void> => {
    const buys = await choose(
        say,
        [
            player => [Mood.neutral, "May I buy a Slayer's Skillcape, please?"],
            master => [
                Mood.neutral,
                'Well you have performed well as a student. I guess you have earned the right to wear such a prestigious cape now.',
            ],
            master => [Mood.neutral, 'That will be 99000 coins, please.'],
        ],
        [
            ["I've changed my mind, I don't want it.", false],
            ["Great; I've always wanted one!", true],
        ],
    );
    if (buys === undefined) {
        return;
    }
    if (!buys) {
        await say([
            player => [Mood.neutral, "I've changed my mind; I don't want it."],
            master => [Mood.neutral, 'Okay. Well, if you change it back again, I will be waiting.'],
        ]);
        return;
    }
    if (!(await say([player => [Mood.neutral, "Great, I've always wanted one!"]]))) {
        return;
    }
    if (!canAffordSkillcape(player)) {
        await say([
            player => [Mood.neutral, "But, unfortunately, I don't have enough money with me."],
            master => [Mood.neutral, 'Well, come back and see me when you do.'],
        ]);
    } else if (!hasRoomForSkillcape(player)) {
        await say([
            master => [
                Mood.neutral,
                "Unfortunately all Skillcapes are only available with a free hood, it's part of a skill promotion deal; buy one get one free, you know. So you'll need to free up some inventory space before I can sell you one.",
            ],
        ]);
    } else {
        sellSkillcape(player, 'slayer', 'rs:slayer_hood');
        await say([master => [Mood.neutral, `Good hunting, ${player.username}.`]]);
    }
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const masterId = masterByNpc(npc.key);
    if (!masterId) {
        return;
    }
    const say: Say = tree => dialogue([player, { npc, key: 'master' }], tree);
    const met = player.savedMetadata[SLAYER_KEY] !== undefined;
    const choice = await choose<'who' | 'assign' | 'trade' | 'cape' | 'nothing'>(
        say,
        [master => [Mood.quiz, "'Ello, and what are you after then?"]],
        [
            met ? ['I need another assignment.', 'assign'] : ['Who are you?', 'who'],
            ['Do you have anything for trade?', 'trade'],
            ...(masterId === 'duradel' && isMaster(player, 'slayer')
                ? [['Can you sell me a Slayer Skillcape?', 'cape'] as [string, 'cape']]
                : []),
            ['Er...nothing...', 'nothing'],
        ],
    );
    if (choice === 'who') {
        await introduce(player, masterId, say);
    } else if (choice === 'assign') {
        await reassign(player, masterId, say);
    } else if (choice === 'cape') {
        await sellCape(player, say);
    } else if (choice === 'nothing') {
        await say([player => [Mood.neutral, 'Er... Nothing...']]);
    } else if (choice === 'trade') {
        const finished = await say([
            player => [Mood.quiz, 'Do you have anything for trade?'],
            master => [Mood.happy, 'I have a wide selection of Slayer equipment; take a look!'],
        ]);
        if (finished) {
            findShop(SHOP)?.open(player);
        }
    }
};

const trade: npcInteractionActionHandler = ({ player }) => findShop(SHOP)?.open(player);

/** Who struck each monster last: a blow that leaves it nothing is the one that killed it. */
const finalBlows = new WeakMap<Npc, Actor | null>();

const struck: combatHitActionHandler = ({ target, source }) => {
    if (isNpc(target) && hitpointsOf(target) === 0) {
        finalBlows.set(target, source);
    }
};

/**
 * A kill counts for the player who did the most damage and for the one who struck last, their Slayer experience, the
 * monster's hitpoints, split between them (Jagex, 31 January 2005 and the FAQ of 2007).
 */
const count = (npc: Npc, slayers: Player[]): void => {
    for (const slayer of slayers) {
        const task = currentTask(slayer);
        if (!task || !countsFor(task.task, npc.key)) {
            continue;
        }
        task.remaining -= 1;
        slayer.skills.addExp(Skill.SLAYER, maxHitpointsOf(npc) / slayers.length);
        if (task.remaining === 0) {
            slayer.sendMessage("You've completed your task, return to a Slayer Master.");
            slayer.music.jingle(COMPLETED_JINGLE);
        }
    }
};

/**
 * It counts as the monster falls, not with the blow: 75 of 76 recorded kills in OSRS's ordinary worlds, the fall one or two ticks after
 * the blow; and the last of a task says so in that tick too, with the jingle of a Slayer level (1445).
 */
const kill: npcDyingActionHandler = ({ npc, killer, fallsIn }) => {
    const slayers = [...new Set([killer, finalBlows.get(npc) ?? null])].filter((actor): actor is Player => !!actor && isPlayer(actor));
    if (fallsIn === 0) {
        count(npc, slayers);
        return;
    }
    // On the monster's own queue, where its fall waits; not awaited, or the fall would wait for it
    npc.tickQueue.requestTicks({ ticks: fallsIn, type: QueueType.SOFT }).then(
        () => count(npc, slayers),
        () => undefined,
    );
};

/**
 * The enchanted gem puts the player through to the master best able to train them, who need not be the one who set the
 * task (tip.it, October 2006, and the RuneScape wiki of November 2006). Each answer leads back to the other questions.
 */
const activateGem: itemInteractionActionHandler = async ({ player }) => {
    const task = currentTask(player);
    const masterId = bestFor(player);
    const { npc, where } = slayerMaster(masterId)!;
    const say: Say = tree => dialogue([player, { npc, key: 'master' }], tree);
    const questions: { ask: string; answer: DialogueTree }[] = [
        {
            ask: 'How am I doing so far?',
            answer: [
                master =>
                    task
                        ? [
                              Mood.happy,
                              `You're currently assigned to kill ${slayerTask(task.task)!.name}; only ${task.remaining} more to go.`,
                          ]
                        : [Mood.confused, "You need something new to hunt. Come and see me when you can and I'll give you a new task."],
            ],
        },
        { ask: 'Who are you?', answer: [master => [Mood.happy, `My name is ${nameOf(masterId)}; I'm a Slayer Master.`]] },
        {
            ask: 'Where are you?',
            // UNVERIFIED (SL-4): "under Edgeville" for Vannaka is Lost City's; the RuneScape wiki has the place he moved to later
            answer: [master => [Mood.neutral, `You'll find me ${where}. I'll be here when you need a new task.`]],
        },
        {
            ask: 'Got any tips for me?',
            answer: [
                master => [Mood.neutral, task ? slayerTask(task.task)!.tip : 'You need something new to hunt.'],
                player => [Mood.happy, 'Great, thanks!'],
            ],
        },
    ];

    let lines: DialogueTree = [master => [Mood.happy, `Hello there ${player.username}, what can I help you with?`]];
    let farewell = 'Nothing really.';
    let asked: string | null = null;
    while (true) {
        const offered = questions.filter(({ ask }) => ask !== asked);
        const choice = await choose<number>(say, lines, [
            ...offered.map(({ ask }): [string, number] => [ask, questions.findIndex(each => each.ask === ask)]),
            [farewell, -1],
        ]);
        if (choice === undefined) {
            return;
        }
        if (choice === -1) {
            await say([player => [Mood.neutral, farewell]]);
            return;
        }
        const { ask, answer } = questions[choice];
        lines = [player => [Mood.quiz, ask], ...answer];
        asked = ask;
        farewell = "That's all thanks.";
    }
};

const masterNpcs = slayerMasterIds().map(id => slayerMaster(id)!.npc);

export default {
    pluginId: 'rs:slayer_masters',
    hooks: [
        // A quest that speaks through a master answers alone
        { type: 'npc_interaction', npcs: masterNpcs, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
        { type: 'npc_interaction', npcs: masterNpcs, options: 'trade', walkTo: true, handler: trade },
        { type: 'combat_hit', targets: 'npc', npcs: slayerNpcKeys(), handler: struck },
        { type: 'npc_dying', npcs: slayerNpcKeys(), handler: kill },
        { type: 'item_interaction', itemIds: ENCHANTED_GEM, options: 'activate', handler: activateGem },
    ],
};
