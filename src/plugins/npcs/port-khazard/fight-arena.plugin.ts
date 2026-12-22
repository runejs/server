import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { plainTalk } from '../talk/plain-talk';

/**
 * General Khazard's guards, the locals and the barman by his fight arena, as before the Fight Arena quest: Lost City 377's
 * khazard_guard.rs2, local.rs2 and khazard_barman.rs2, words and moods. The OSRS wiki's transcripts are of the same people with
 * their lines written anew. The slaves in the cells have no source of the time and wait for the quest.
 */
const BEER = 'rs:beer';
const BEER_PRICE = 2;

const restricted: DialogueTree = [
    player => [Mood.neutral, `Hello.`],
    npc => [Mood.angry, `This area is restricted, leave now!`],
    npc => [Mood.angry, `OUT! And don't come back.`],
];

/** Those who have asked the barman for a beer. */
const thirsty = new WeakSet<Player>();

export default {
    pluginId: 'rs:fight_arena_folk',
    hooks: [
        plainTalk(['rs:khazard_guard', 'rs:khazard_guard:254'], restricted),
        plainTalk('rs:khazard_guard:255', [
            player => [Mood.neutral, `Hi.`],
            npc => [Mood.angry, `Who goes there?`],
            player => [Mood.confused, `Er... I... um...`],
            npc => [Mood.angry, `I don't know who you are. Get out of my house stranger.`],
        ]),
        plainTalk('rs:khazard_guard:256', [
            player => [Mood.neutral, `Hello.`],
            npc => [Mood.angry, `I don't know you stranger. Get off our land.`],
        ]),
        plainTalk('rs:local', [
            player => [Mood.neutral, `Hello.`],
            npc => [Mood.quiz, `Hello stranger, are you new to these parts? You look lost.`],
            npc => [
                Mood.happy,
                `I suppose you're here for the fight arena? There are some rich folk fighting tomorrow. Should be entertaining.`,
            ],
        ]),
        plainTalk(
            'rs:khazard_barman',
            player => [
                player => [Mood.neutral, `Hello.`],
                npc => [Mood.happy, `Hi, what can I get you? We have a range of quality brews.`],
                options => [
                    `I'll have a beer please.`,
                    [
                        player => [Mood.happy, `I'll have a beer please.`],
                        execute(() => {
                            thirsty.add(player);
                        }),
                    ],
                    `Got any news?`,
                    [
                        player => [Mood.quiz, `Got any news?`],
                        npc => [
                            Mood.happy,
                            `If you want to see the action around here you should visit the famous Khazard fight arena. I've seen some grand battles in my time. Ogres, goblins, even dragons have fought there.`,
                        ],
                        npc => [Mood.sad, `Although you have to feel sorry for some of the slaves sent in there.`],
                    ],
                ],
            ],
            async ({ player, npc }) => {
                if (!thirsty.delete(player)) {
                    return;
                }
                const participants: Parameters<typeof dialogue>[0] = [player, { npc, key: 'npc' }];
                if (coinsHeld(player) < BEER_PRICE) {
                    await dialogue(participants, [
                        npc => [Mood.neutral, `That'll be two coins please.`],
                        player => [Mood.sad, `Oh, I don't have enough money with me.`],
                    ]);
                    return;
                }
                payCoins(player, BEER_PRICE);
                giveOrDrop(player, { itemId: gameId(BEER), amount: 1 });
                await dialogue(participants, [npc => [Mood.happy, `There you go, that's two gold coins.`]]);
            },
        ),
    ],
};
