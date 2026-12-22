import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * Tindel Marchant of Port Khazard (28 February 2005), who for 100 coins finds out what a rusty sword or scimitar was. His
 * talk is the OSRS wiki's Transcript:Tindel Marchant, and the odds are the ones it has from Jagex.
 *
 * UNVERIFIED (OO-7): his face, the neutral one throughout; and that the odds were these in 2006. A recording of his talk
 * would settle the first. His repairs of Barrows armour and One Small Favour are not here.
 */
const FEE = 100;
const COINS = 'rs:coins';
const ANTIQUE = { min: 1500, max: 1999 };

interface Find {
    /** Out of 100. */
    weight: number;
    item: string;
    /** What it turned out to be, in his words, and in the box that gives it. */
    said: string;
    given: string;
}

const find = (weight: number, item: string, said: string, given = said): Find => ({ weight, item, said, given });

/** What a rusty weapon turns out to be. The two hundredths left are an antique and nothing. */
const FINDS: Record<string, Find[]> = {
    'rs:rusty_sword': [
        find(17, 'rs:bronze_sword', 'a bronze shortsword'),
        find(7, 'rs:bronze_longsword', 'a bronze long sword'),
        find(20, 'rs:iron_sword', 'an iron shortsword'),
        find(37, 'rs:iron_longsword', 'a long sword'),
        find(6, 'rs:steel_sword', 'a steel shortsword'),
        find(4, 'rs:steel_longsword', 'a steel long sword'),
        find(3, 'rs:black_sword', 'a black shortsword'),
        find(2, 'rs:black_longsword', 'a black longsword'),
        find(1, 'rs:mithril_sword', 'a mithril shortsword'),
        find(1, 'rs:mithril_longsword', 'a mithril long sword'),
    ],
    'rs:rusty_scimitar': [
        find(24, 'rs:bronze_scimitar', 'a bronze scimitar'),
        find(57, 'rs:iron_scimitar', 'an iron scimitar'),
        find(10, 'rs:steel_scimitar', 'a steel scimitar'),
        find(5, 'rs:black_scimitar', 'a black scimitar'),
        find(2, 'rs:mithril_scimitar', 'a mithril scimitar'),
    ],
};
const SWORD = 'rs:rusty_sword';
const SCIMITAR = 'rs:rusty_scimitar';

/** What a roll of 1 to 100 finds: a weapon, an antique he buys, or nothing. */
export const findOn = (rusty: string, roll: number): Find | 'antique' | 'nothing' => {
    let upTo = 0;
    for (const found of FINDS[rusty]) {
        upTo += found.weight;
        if (roll <= upTo) {
            return found;
        }
    }
    return roll === upTo + 1 ? 'antique' : 'nothing';
};

const identify = async (player: Player, npc: Npc, rusty: string): Promise<void> => {
    const participants = [player, { npc, key: 'tindel' }];
    if (coinsHeld(player) < FEE) {
        await dialogue(participants, [
            tindel => [Mood.neutral, `Sorry my friend, but you don't seem to have enough money to cover my fee!`],
        ]);
        return;
    }
    if (player.removeFirstItem(gameId(rusty)) === -1) {
        return;
    }
    payCoins(player, FEE);
    const found = findOn(rusty, randomBetween(1, 100));
    const name = rusty === SWORD ? 'sword' : 'scimitar';
    // The box shows the sword for a scimitar too
    const handed = await dialogue(participants, [items => [SWORD, COINS, `You hand Tindel ${FEE} coins plus the rusty ${name}.`]]);

    // Theirs from here on, whether they hear him out or walk off
    if (found === 'nothing') {
        if (handed) {
            await dialogue(participants, [
                tindel => [Mood.neutral, `Sorry my friend, but the item wasn't worth anything. I've disposed of it for you.`],
            ]);
        }
    } else if (found === 'antique') {
        const price = randomBetween(ANTIQUE.min, ANTIQUE.max);
        giveOrDrop(player, { itemId: gameId(COINS), amount: price });
        if (handed) {
            await dialogue(participants, [
                tindel => [
                    Mood.neutral,
                    `Wow! The item you gave me was a very rare antique...no real use...but hey, it's worth some money!`,
                ],
                item => [COINS, `Tindel gives you ${price} coins.`],
                tindel => [Mood.neutral, `That's a fair price for the item! I'll add it to my collection!`],
            ]);
        }
    } else {
        giveOrDrop(player, { itemId: gameId(found.item), amount: 1 });
        if (handed) {
            await dialogue(participants, [
                tindel => [Mood.neutral, `There you go my friend, it turned out to be ${found.said}.`],
                item => [found.item, `Tindel gives you ${found.given}.`],
            ]);
        }
    }
};

/** Whichever rusty weapon the player has, the one they choose when they have both. */
const giveSword = async (player: Player, npc: Npc): Promise<void> => {
    const held = [SWORD, SCIMITAR].filter(rusty => player.inventory.has(gameId(rusty)));
    let chosen: string | undefined = held[0];
    if (held.length > 1) {
        chosen = undefined;
        await dialogue(
            [player],
            [
                text => 'Which would you like to identify?',
                options => ['The sword', [execute(() => (chosen = SWORD))], 'The scimitar', [execute(() => (chosen = SCIMITAR))]],
            ],
        );
    } else if (!chosen) {
        await dialogue(
            [player, { npc, key: 'tindel' }],
            [tindel => [Mood.neutral, `Sorry my friend, but you don't seem to have any swords that need to be identified.`]],
        );
    }
    if (chosen) {
        await identify(player, npc, chosen);
    }
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'tindel' }];
    if (!(await dialogue(participants, [tindel => [Mood.neutral, `Hello there! Welcome to my special antiques boutique.`]]))) {
        return;
    }
    let next: 'menu' | 'sword' | 'end' = 'menu';
    while (next === 'menu') {
        next = 'end';
        const again = execute(() => (next = 'menu'));
        await dialogue(participants, [
            options => [
                `What do you do here?`,
                [
                    player => [Mood.neutral, `What do you do here?`],
                    tindel => [
                        Mood.neutral,
                        `I'm a specialist at identifying rare and antique weapons, specifically swords, but I plan to branch out. If you have any old and rusty weapons that you want me to check out, just show them to me, pay me 100 Gold and`,
                    ],
                    tindel => [Mood.neutral, `I'll see if you have an antique on your hands.`],
                    tindel => [
                        Mood.neutral,
                        `I can also repair some antique weapons and armours, just show me the item and I'll let you know if I can repair it and for how much.`,
                    ],
                    again,
                ],
                `What's involved?`,
                [
                    player => [Mood.neutral, `What's involved?`],
                    tindel => [
                        Mood.neutral,
                        `Well, pay me 100 Gold and I'll see if any rusty swords that you've found are actually worth anything. Some of them might be worth some money! If it's an antique item though, I reserve the right to purchase it`,
                    ],
                    tindel => [Mood.neutral, `immediately for adding to my own personal collection. I'll give you fair price for it.`],
                    again,
                ],
                `What do I get from this?`,
                [
                    player => [Mood.neutral, `What do I get from this?`],
                    tindel => [
                        Mood.neutral,
                        `If I can reclaim the sword with my own specialist skills, I'll return it to you in peak condition. If it's an antique, I'll just give you what I think it's worth and I generally pay quite well. However, if it's just a piece of junk, I'll`,
                    ],
                    tindel => [Mood.neutral, `simply give you the bad news and get rid of the item for you.`],
                    again,
                ],
                `Ok, I'll give it a go!`,
                [player => [Mood.neutral, `Ok, I'll give it a go!`], execute(() => (next = 'sword'))],
                `Ok, thanks.`,
                [player => [Mood.neutral, `Ok, thanks.`]],
            ],
        ]);
    }
    if ((next as string) === 'sword') {
        await giveSword(player, npc);
    }
};

const showWeapon: itemOnNpcActionHandler = ({ player, npc, item }) =>
    void identify(player, npc, item.itemId === gameId(SWORD) ? SWORD : SCIMITAR);

const TINDEL = 'rs:tindel_marchant';

const plugin: ContentPlugin = {
    pluginId: 'rs:tindel_marchant',
    hooks: [
        { type: 'npc_interaction', npcs: TINDEL, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talk },
        {
            type: 'npc_interaction',
            npcs: TINDEL,
            options: 'sword give',
            walkTo: true,
            handler: ({ player, npc }) => void giveSword(player, npc),
        },
        { type: 'item_on_npc', npcs: TINDEL, itemIds: [SWORD, SCIMITAR], walkTo: true, handler: showWeapon },
    ],
};

export default plugin;
