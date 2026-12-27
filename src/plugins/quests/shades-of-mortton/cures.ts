import type { ItemOnNpcAction, itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import { type NpcInteractionAction, PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { mutters } from '@plugins/npcs/mortton/mutters';
import { Mood } from '@plugins/quests/mesanim';
import { dosesIn, usesUp } from './doses';
import { type Man, PERMANENT_SERUM, SERUM, Stage, stageOf, stateOf, update, updateVisit, visitOf } from './stages';

/**
 * Razmire and Ulsquire, afflicted and themselves: razmire_keelgan.rs2 and ulsquire_shauncy.rs2, and OSRS 1846. Serum turns the man for
 * everybody to see; but he talks sense only to whoever has cured him, and for as long as that lasts.
 */
export const LOOKS: Record<Man, { afflicted: string; himself: string }> = {
    razmire: { afflicted: 'rs:afflicted_razmire', himself: 'rs:razmire_keelgan' },
    ulsquire: { afflicted: 'rs:afflicted_ulsquire', himself: 'rs:ulsquire_shauncy' },
};
const NAMES: Record<Man, string> = { razmire: 'Razmire', ulsquire: 'Ulsquire' };

/** How long he looks himself, and is so to the player: t7189 to 7390, 7403 to 7604, 9123 to 9324, 9634 to 9835, all alike. */
const LOOKS_CURED_FOR = 200;
const CURED_FOR = 201;
/** t10381 and t10418 gave 197 and 207; the bounds are Lost City's. */
const THANKS = { least: 180, most: 220 };
const POURS = 'rs:sound/oil_pour';

/** The tick from which each looks afflicted again. */
const cured = new WeakMap<Npc, number>();

const becomes = (npc: Npc, key: string): void => {
    if (npc.key !== key) {
        npc.changeType(key);
    }
};
const turnsBack = (npc: Npc, man: Man): void => {
    cured.delete(npc);
    becomes(npc, LOOKS[man].afflicted);
};

const looksHimself = (npc: Npc, man: Man): void => {
    const until = activeWorld.currentTick + LOOKS_CURED_FOR;
    cured.set(npc, until);
    becomes(npc, LOOKS[man].himself);
    void activeWorld.ticks(LOOKS_CURED_FOR).then(() => {
        if (npc.exists && cured.get(npc) === until) {
            turnsBack(npc, man);
        }
    });
};

const isHimselfTo = (player: Player, man: Man): boolean =>
    visitOf(player).curedUntil[man] !== undefined || !!stateOf(player).curedForGood[man];

const curedFor = (player: Player, man: Man): void => {
    const until = activeWorld.currentTick + CURED_FOR;
    updateVisit(player, { curedUntil: { ...visitOf(player).curedUntil, [man]: until } });
    void activeWorld.ticks(CURED_FOR).then(() => {
        const { curedUntil } = visitOf(player);
        if (curedUntil[man] === until) {
            updateVisit(player, { curedUntil: { ...curedUntil, [man]: undefined } });
        }
    });
};

type Talks = (action: Pick<NpcInteractionAction, 'player' | 'npc'>) => Promise<void>;

/** What he says first of all: the first time that he is cured, or any other. */
export const greets = (player: Player, man: Man): DialogueTree => {
    if (!stateOf(player).curedOnce[man]) {
        update(player, { curedOnce: { ...stateOf(player).curedOnce, [man]: true } });
        return [
            npc => [
                Mood.neutral,
                `Ah, excellent, you've made your own serum and it seems to work well! Many thanks for using the Serum on me! But beware, I may start to change back soon!`,
            ],
        ];
    }
    return [npc => [Mood.happy, man === 'razmire' ? `Ah, it's you, how's it going?` : `Ah, hello again, what can I do for you now?`]];
};

/** Talked to: he answers whoever has cured him, and to anybody else he is afflicted, though he looked himself a moment ago. */
export const talksTo =
    (man: Man, talks: Talks): npcInteractionActionHandler =>
    async action => {
        const { player, npc } = action;
        if (isHimselfTo(player, man)) {
            becomes(npc, LOOKS[man].himself);
            if (!cured.has(npc)) {
                looksHimself(npc, man);
            }
            return talks(action);
        }
        if (npc.key === LOOKS[man].afflicted) {
            return PASS;
        }
        turnsBack(npc, man);
        return mutters(action);
    };

const USED_ALREADY: DialogueTree = [
    npc => [Mood.happy, `You've already used the permanent serum on me, you don't need to use that any more.`],
];

/** Tried with a serum of somebody else's making. */
const isStale = async ({ player, npc }: ItemOnNpcAction, man: Man): Promise<void> => {
    looksHimself(npc, man);
    const isHeardOut = await dialogue(
        [player, { npc, key: 'npc' }],
        [npc => [Mood.confused, `The serum it works...but it's not too fresh, make some yourself and then it might work for longer.`]],
    );
    turnsBack(npc, man);
    if (isHeardOut) {
        await mutters({ player, npc } as NpcInteractionAction);
    }
};

const curesForGood = async ({ player, npc, item }: ItemOnNpcAction, man: Man): Promise<boolean> => {
    if (stateOf(player).curedForGood[man]) {
        return dialogue([player, { npc, key: 'npc' }], USED_ALREADY);
    }
    player.playSound(POURS);
    const amount = randomBetween(THANKS.least, THANKS.most);
    let isPaid = false;
    // The dose goes with the coins (t10298 and 10381)
    const pays = (): void => {
        isPaid = usesUp(player, PERMANENT_SERUM, item.itemId);
        if (isPaid) {
            update(player, { curedForGood: { ...stateOf(player).curedForGood, [man]: true } });
            giveOrDrop(player, { itemId: gameId('rs:coins'), amount });
        }
    };
    const isHeardOut = await dialogue(
        [player, { npc, key: 'npc' }],
        [
            npc => [
                Mood.happy,
                `Well done - I feel this serum is really working on me. I think you've cracked it, my friend! I'd like to give you something for your trouble!`,
            ],
            execute(pays),
            item => ['rs:coins', `${NAMES[man]} gives you ${amount} gold coins.`],
        ],
    );
    return isHeardOut && isPaid;
};

export const usesSerumOn =
    (man: Man, talks: Talks): itemOnNpcActionHandler =>
    async action => {
        const { player, npc, item } = action;
        const isPermanent = dosesIn(PERMANENT_SERUM, item.itemId) > 0;
        if (isPermanent) {
            looksHimself(npc, man);
            if (await curesForGood(action, man)) {
                await talks({ player, npc });
            }
            return;
        }
        if (!usesUp(player, SERUM, item.itemId)) {
            return;
        }
        player.playSound(POURS);
        if (stageOf(player) < Stage.madeSerum) {
            await isStale(action, man);
            return;
        }
        looksHimself(npc, man);
        curedFor(player, man);
        if (!stateOf(player).curedForGood[man] || (await dialogue([player, { npc, key: 'npc' }], USED_ALREADY))) {
            await talks({ player, npc });
        }
    };
