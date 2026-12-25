import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { onObstacle, walkOverTo } from '@plugins/skills/agility/obstacles';
import { takeItems } from '@plugins/travel/fare';
import { understandsGhosts, understood } from './ghostspeak';

/**
 * The two energy barriers into Port Phasmatys and the ghosts that guard them: two ecto-tokens to go in, free after Ghosts Ahoy
 * (Jagex's manual, articles 1716 and 2612). Pass asks the guards, Pay-toll pays them at once, which needs no ghostspeak amulet
 * (the OSRS wiki's Ghost guard, rev 15409363); the words are its transcript's (rev 14328656). The two steps through are OSRS
 * recordings 1846's and 1857's. On film: the toll paid by Pay-toll, with its line (15 April 2007, YouTube CPmoRiTbTy4 at 5:58),
 * and the guard letting somebody through who has done the quest (25 June 2006, UK6rFZ_TLrc at 5:28).
 */
// UNVERIFIED (MT-41): the guard's and the player's faces and the title over their menu; that the way out is free, after "whenever
// they want to enter"; and what the guards say to somebody without two tokens who offers them: here the toll again. A recording
// or film of each would settle them.
const BARRIER = 'rs:object/5259';
const GUARD = 'rs:ghost_guard';
const TOKEN = 'rs:ecto_token';
const TOLL = 2;
const QUEST = 'rs:ghosts_ahoy';
const GUARD_NEAR = 6;

/** Each barrier spans two tiles across the way in; `into` is the step towards the town. */
const GATES = [
    { x: 3659, y: 3508, into: { x: 0, y: -1 } },
    { x: 3652, y: 3485, into: { x: 1, y: 0 } },
];
type Gate = (typeof GATES)[number];

const gateBy = (at: { x: number; y: number }): Gate =>
    GATES.reduce((nearest, gate) =>
        Math.hypot(gate.x - at.x, gate.y - at.y) < Math.hypot(nearest.x - at.x, nearest.y - at.y) ? gate : nearest,
    );

const isInside = (player: Player, { x, y, into }: Gate): boolean => (player.position.x - x) * into.x + (player.position.y - y) * into.y > 0;

const passesFree = (player: Player): boolean => questStageReached(questProgressOf(player, QUEST), 'complete');
const canPay = (player: Player): boolean => player.inventory.amount(gameId(TOKEN)) >= TOLL;

const walkThrough = (player: Player, { x, y, into }: Gate): Promise<void> => {
    const way = isInside(player, { x, y, into }) ? -1 : 1;
    const { position } = player;
    // Onto whichever of the barrier's two tiles is nearer, also from its side, and straight across
    const nearer = (first: number, at: number): number => Math.min(Math.max(at, first), first + 1);
    const on =
        into.x === 0 ? new Position(nearer(x, position.x), y, position.level) : new Position(x, nearer(y, position.y), position.level);
    return onObstacle(player, async () => {
        await walkOverTo(player, on);
        await walkOverTo(player, new Position(on.x + way * into.x, on.y + way * into.y, on.level));
    });
};

const payAndPass = async (player: Player, gate: Gate): Promise<void> => {
    if (canPay(player)) {
        takeItems(player, gameId(TOKEN), TOLL);
        player.sendMessage(`You pay the ${TOLL} ectoken toll to enter Port Phasmatys.`);
        await walkThrough(player, gate);
    }
};

/** What the guards say to whoever wants in; whether they may go through, paying. */
const askForToll = async (player: Player, npc: Npc | string): Promise<boolean> => {
    if (!understandsGhosts(player)) {
        await dialogue(
            [player],
            [
                text =>
                    `The ghostly guards wail at you incomprehensibly, and though you cannot understand their exact words you understand their meaning - you may not pass the barriers of Port Phasmatys.`,
            ],
        );
        return false;
    }
    const toll = `All visitors to Port Phasmatys must pay a toll charge of ${TOLL} Ectotokens.`;
    let pays = false;
    await dialogue(
        [player, { npc, key: 'guard' }],
        [
            guard => [Mood.neutral, toll],
            options =>
                titled('What would you like to say?', [
                    `I would like to enter Port Phasmatys - here's ${TOLL} Ectotokens.`,
                    [
                        player => [Mood.neutral, `I would like to enter Port Phasmatys - here's ${TOLL} Ectotokens.`],
                        ...(canPay(player) ? [execute(() => (pays = true))] : [guard => [Mood.neutral, toll]]),
                    ],
                    `I'm not paying you Ectotokens just to go through a gate.`,
                    [
                        player => [Mood.angry, `I'm not paying you Ectotokens just to go through a gate.`],
                        guard => [Mood.neutral, `Sorry - it's Town Policy.`],
                    ],
                    `Where can I get Ectotokens?`,
                    [
                        player => [Mood.quiz, `Where can I get Ectotokens?`],
                        guard => [
                            Mood.neutral,
                            `You need to go to the Temple and earn some. Talk to the disciples - they will tell you how.`,
                        ],
                    ],
                ]),
        ],
    );
    return pays;
};

/** Those who have done Ghosts Ahoy are told so, and go through. */
const waveThrough = (player: Player, npc: Npc | string): Promise<boolean> =>
    understandsGhosts(player)
        ? dialogue(
              [player, { npc, key: 'guard' }],
              [
                  guard => [
                      Mood.neutral,
                      `All visitors to Port Phasmatys must pay a toll charge of ${TOLL} Ectotokens. However, you have done the ghosts of our town a service that surpasses all value, so you may pass without charge.`,
                  ],
              ],
          )
        : dialogue(
              [player],
              [
                  text =>
                      `The ghostly guards wail at you incomprehensibly, and though you cannot understand their exact words you understand their meaning - you may pass the barriers of Port Phasmatys without charge.`,
              ],
          );

const guardBy = (gate: Gate): Npc | string =>
    activeWorld.npcList.find(
        npc => npc?.exists && npc.key === GUARD && Math.hypot(npc.position.x - gate.x, npc.position.y - gate.y) <= GUARD_NEAR,
    ) ?? GUARD;

const pass = async ({ player, position }: ObjectInteractionAction): Promise<void> => {
    const gate = gateBy(position);
    if (isInside(player, gate)) {
        await walkThrough(player, gate);
    } else if (passesFree(player)) {
        if (await waveThrough(player, guardBy(gate))) {
            await walkThrough(player, gate);
        }
    } else if (await askForToll(player, guardBy(gate))) {
        await payAndPass(player, gate);
    }
};

const payToll = async (action: ObjectInteractionAction): Promise<void> => {
    const { player, position } = action;
    const gate = gateBy(position);
    if (isInside(player, gate) || passesFree(player)) {
        await walkThrough(player, gate);
    } else if (canPay(player)) {
        await payAndPass(player, gate);
    } else {
        await pass(action);
    }
};

/** Talked to, a guard asks the same, and whoever pays walks up to the barrier and through. */
const talkToGuard = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const free = passesFree(player);
    if (!(await (free ? waveThrough(player, npc) : askForToll(player, npc)))) {
        return;
    }
    const gate = gateBy(npc.position);
    const at = new Position(gate.x, gate.y, 0);
    const { object } = activeWorld.findObjectAtLocation(player, Number(BARRIER.split('/')[1]), at);
    if (!object || isInside(player, gate)) {
        return;
    }
    player.interact({
        target: { kind: 'object', object, position: at },
        run: () => (free ? walkThrough(player, gate) : payAndPass(player, gate)),
    });
};

const SAYINGS = [
    `What do you want, mortal?`,
    `We do not talk to the warm-bloods.`,
    `Why did we have to listen to that maniacal priest?`,
    `This cold wind blows right through you, doesn't it?`,
    `Worship the Ectofuntus all you want, but don't bother us, human.`,
];

/** The townsfolk (Transcript:Ghost villager, rev 14887040). */
const talkToVillager = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'villager' }], [villager => [Mood.neutral, SAYINGS[randomBetween(0, SAYINGS.length - 1)]]]);
};

/** Their quests' talk is heard before this. */
const talk = { type: 'npc_interaction', options: 'talk-to', walkTo: true, priority: -20, mayPass: true };

export default {
    pluginId: 'rs:phasmatys_gates',
    hooks: [
        { type: 'object_interaction', objectIds: BARRIER, options: 'pass', walkTo: true, scriptArriveDelay: true, handler: pass },
        {
            type: 'object_interaction',
            objectIds: BARRIER,
            options: 'pay-toll(2-ecto)',
            walkTo: true,
            scriptArriveDelay: true,
            handler: payToll,
        },
        { ...talk, npcs: GUARD, handler: talkToGuard },
        { ...talk, npcs: 'rs:ghost_villager', handler: understood(talkToVillager) },
    ],
} as ContentPlugin;
