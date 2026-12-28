import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { dosesIn, usesUp } from './doses';
import { PERMANENT_SERUM, SERUM } from './stages';

/** The rest of Mort'ton, cured for a while by a dose of either serum, and grateful for it: afflicted.rs2. */
const CURED: Record<string, string> = {
    'rs:afflicted': 'rs:mort_ton_local',
    'rs:afflicted:1258': 'rs:mort_ton_local:1256',
    'rs:afflicted:1261': 'rs:mort_ton_local:1259',
    'rs:afflicted:1262': 'rs:mort_ton_local:1260',
};
export const AFFLICTED = Object.keys(CURED);
export const LOCALS = Object.values(CURED);
const CURED_FOR = 50;

export interface Thanks {
    of: number;
    item: string;
    amount: [number, number];
    /** What the box says: `one` of a single one where it has a word for that. */
    says: string;
    one?: string;
}
const thanks = (of: number, item: string, amount: [number, number], says: string, one?: string): Thanks => ({
    of,
    item,
    amount,
    says,
    one,
});
const COINS = 'some coins';
const OIL = 'some olive oil';
const LOGS = 'some logs';

/**
 * UNVERIFIED (CQ-111 i): what they give, and how often: Lost City's lists, which are Old School's. That they "will reward you with herbs, cash a
 * some other items" is tip.it's (22 August 2006), and that Serum 208 brings better ones Jagex's news of 17 May 2005. Films of many cures would
 * settle it.
 */
export const FOR_SERUM: Thanks[] = [
    thanks(59, 'rs:coins', [10, 20], COINS),
    thanks(26, 'rs:swamp_paste', [1, 20], 'some swamp paste'),
    thanks(20, 'rs:olive_oil_1', [1, 3], OIL),
    thanks(15, 'rs:olive_oil_2', [1, 3], OIL),
    thanks(8, 'rs:olive_oil_3', [1, 1], OIL),
    thanks(11, 'rs:olive_oil_4', [1, 1], OIL),
    thanks(30, 'rs:vial:water', [1, 3], 'some water vials', 'a water vial'),
    thanks(40, 'rs:logs', [1, 5], LOGS),
    thanks(34, 'rs:grimy_tarromin', [1, 3], 'some herbs', 'a herb'),
    thanks(3, 'rs:hammer', [1, 1], 'a hammer'),
    thanks(10, 'rs:vial', [1, 3], 'some empty vials', 'an empty vial'),
];
export const FOR_PERMANENT_SERUM: Thanks[] = [
    thanks(30, 'rs:coins', [30, 40], COINS),
    thanks(16, 'rs:grimy_tarromin', [2, 5], 'some herbs'),
    thanks(14, 'rs:limestone_brick', [1, 5], 'some limestone'),
    thanks(14, 'rs:swamp_paste', [10, 35], 'some swamp paste'),
    thanks(10, 'rs:olive_oil_1', [2, 5], OIL),
    thanks(7, 'rs:olive_oil_2', [2, 5], OIL),
    thanks(5, 'rs:olive_oil_4', [1, 3], OIL),
    thanks(5, 'rs:logs', [1, 5], LOGS),
    thanks(4, 'rs:olive_oil_3', [1, 3], OIL),
    thanks(4, 'rs:bronze_key_red', [1, 1], 'a strange key'),
    thanks(4, 'rs:oak_logs', [1, 5], 'some oak logs'),
    thanks(3, 'rs:bronze_key_crimson', [1, 1], 'a strange key'),
    thanks(3, 'rs:bronze_key_brown', [1, 1], 'a strange key'),
    thanks(2, 'rs:lean_snail', [1, 3], 'some snails', 'a snail'),
    thanks(3, 'rs:thin_snail', [1, 3], 'some snails', 'a snail'),
    thanks(2, 'rs:willow_logs', [1, 5], 'some willow logs'),
    thanks(1, 'rs:maple_logs', [1, 5], 'some maple logs'),
    thanks(1, 'rs:fat_snail', [1, 3], 'some snails', 'a snail'),
];

const draw = (list: Thanks[]): Thanks => {
    let roll = randomBetween(0, list.reduce((sum, { of }) => sum + of, 0) - 1);
    return list.find(({ of }) => (roll -= of) < 0)!;
};

const cures = (npc: Npc, afflicted: string): void => {
    npc.changeType(CURED[afflicted]);
    npc.stopAnimation();
    void activeWorld.ticks(CURED_FOR).then(() => {
        if (npc.exists) {
            npc.changeType(afflicted);
        }
    });
};

const givesThanks = (player: Player, list: Thanks[]): DialogueTree => {
    const { item: itemKey, amount: bounds, says, one } = draw(list);
    const amount = randomBetween(bounds[0], bounds[1]);
    return [
        execute(() => {
            const itemId = gameId(itemKey);
            if (STACKS.includes(itemKey)) {
                giveOrDrop(player, { itemId, amount });
            } else {
                for (let given = 0; given < amount; given++) {
                    giveOrDrop(player, { itemId, amount: 1 });
                }
            }
        }),
        item => [itemKey, `The local gives you ${amount === 1 && one ? one : says}.`],
    ];
};
const STACKS = ['rs:coins', 'rs:swamp_paste'];

export const usesSerumOnLocal: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const isPermanent = dosesIn(PERMANENT_SERUM, item.itemId) > 0;
    if (!CURED[npc.key] || !usesUp(player, isPermanent ? PERMANENT_SERUM : SERUM, item.itemId)) {
        return;
    }
    // Without a sound, as recorded (3088 t3515); Razmire and Ulsquire have one
    cures(npc, npc.key);
    await dialogue(
        [player, { npc, key: 'local' }],
        [
            local => [
                Mood.happy,
                isPermanent
                    ? `Oh... thank you, you used the permanent serum on me. Here have something for your trouble.`
                    : `Oh... thank you, you used the serum on me. Here have something for your trouble.`,
            ],
            ...givesThanks(player, isPermanent ? FOR_PERMANENT_SERUM : FOR_SERUM),
        ],
    );
};

export const talkToLocal: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'local' }],
        [local => [Mood.happy, `Oh I feel much better for that super serum, I really hate it when I'm afflicted!`]],
    );
};
