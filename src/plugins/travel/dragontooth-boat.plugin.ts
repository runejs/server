import { gameId } from '@engine/config/item-keys';
import { darken, lighten } from '@engine/interface/fade';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { understandsGhosts, understood } from '@plugins/npcs/morytania/ghostspeak';
import { type TalkHook, plainTalk } from '@plugins/npcs/talk/plain-talk';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from './fare';

/**
 * The Ghost Captain's rowing boat between Port Phasmatys and Dragontooth Island, for 25 ecto-tokens there and back (the RuneScape wiki's Dragontooth
 * Island of 11 November 2007). The crossing is OSRS's, recorded there and back (703 t767, 1846 t12383 and t12391): the view goes dark with the line,
 * four ticks later one is across, and a tick after that it lightens. The words are its Transcript:Ghost captain, without the 500 tokens for good, which
 * no page of 2007 knows; the other Ghost Captain's, by the ghost ship, are Transcript:Ghost captain (ghostship).
 *
 * UNVERIFIED (MF-189): that the words and the dark crossing are of 2006, and the faces; that the line stands in the chatbox, where OSRS writes it across the
 * dark; and what he says to somebody without the tokens: his offer, and the player's no. A film of 2006 of the crossing would settle them.
 */
const TOKEN = 'rs:ecto_token';
const FARE = 25;
/** scriptDelay lasts a tick longer than its number. */
const CROSSES_IN_TICKS = 4;

interface Shore {
    at: Position;
    line: string;
}
const ISLAND: Shore = { at: new Position(3792, 3559), line: 'After a long boat trip you arrive at Dragontooth Island.' };
/** The island is nowhere wider than this, and the captain's other quay ninety tiles away. */
const ISLAND_REACH = 40;
const PHASMATYS: Shore = { at: new Position(3702, 3487), line: 'After a long boat trip you return to Port Phasmatys.' };

const crossTo = async (player: Player, { at, line }: Shore, fare = 0): Promise<void> => {
    player.sendMessage(line);
    void darken(player);
    try {
        await player.delayManager.scriptDelay(CROSSES_IN_TICKS - 1);
    } catch {
        // Out of the world halfway: they log in where they stepped aboard, with their fare
        return;
    }
    takeItems(player, gameId(TOKEN), fare);
    player.teleport(at);
    await activeWorld.ticks(1);
    void lighten(player);
};

const notNow: DialogueTree = [player => [Mood.neutral, `Not now, thanks.`]];

const offerOf = (player: Player, pays: () => void): DialogueTree => [
    npc => [
        Mood.neutral,
        `Would you like to visit Dragontooth Island? It is a most pleasant island in the sea between Morytania and the lands of the east. It'll cost you ${FARE} ectotokens for the return trip.`,
    ],
    ...(player.inventory.amount(gameId(TOKEN)) >= FARE
        ? [
              options => [
                  `Okay, here's ${FARE} ectotokens. Let's go.`,
                  [player => [Mood.happy, `Okay, here's ${FARE} ectotokens. Let's go.`], execute(pays)],
                  `Not now, thanks.`,
                  notNow,
              ],
          ]
        : notNow),
];

/** On the island he takes anybody home, whether they understand him or not. */
const onTheIsland = (player: Player, goes: () => void): DialogueTree => {
    const understands = understandsGhosts(player);
    const wail: DialogueTree = [npc => [Mood.neutral, `Woooo wooo wooooo woooo`]];
    return [
        options => [
            `Can you take me back to Phasmatys, now?`,
            [
                player => [Mood.quiz, `Can you take me back to Phasmatys, now?`],
                ...(understands
                    ? [npc => [Mood.neutral, `Yes, climb in.`]]
                    : [text => `The ghost sailor wails at you incomprehensibly, and points at the boat, nodding his ghostly head.`]),
                execute(goes),
            ],
            `There isn't much on this island, is there?`,
            [
                player => [Mood.neutral, `There isn't much on this island, is there?`],
                ...(understands
                    ? [
                          npc => [Mood.happy, `Beautiful isn't it?`],
                          player => [Mood.angry, `But it cost me a lot of ectotokens to get here!`],
                          npc => [Mood.neutral, `Worth every token, if you ask me.`],
                      ]
                    : wail),
                leadTo(() => onTheIsland(player, goes)),
            ],
            `Actually, I don't want anything.`,
            [player => [Mood.neutral, `Actually, I don't want anything.`], ...(understands ? [] : wail)],
        ],
    ];
};

const talkToCaptain: TalkHook['handler'] = async action => {
    const { player, npc } = action;
    const boards = async (tree: (goes: () => void) => DialogueTree, shore: Shore, fare = 0): Promise<void> => {
        let going = false;
        const heard = await dialogue(
            [player, { npc, key: 'npc' }],
            tree(() => (going = true)),
        );
        if (heard && going) {
            await crossTo(player, shore, fare);
        }
    };
    if (Math.abs(player.position.x - ISLAND.at.x) < ISLAND_REACH) {
        await boards(goes => onTheIsland(player, goes), PHASMATYS);
        return;
    }
    await understood(() => boards(goes => offerOf(player, goes), ISLAND, FARE))(action);
};

export default {
    pluginId: 'rs:dragontooth_boat',
    hooks: [
        { ...plainTalk('rs:ghost_captain', []), handler: talkToCaptain },
        {
            ...plainTalk('rs:ghost_captain:1705', []),
            handler: understood(async ({ player, npc }) => {
                await dialogue(
                    [player, { npc, key: 'npc' }],
                    [
                        player => [Mood.quiz, `Where do you sail to?`],
                        npc => [
                            Mood.neutral,
                            `At the moment, nowhere. The mini-Ectofuntus that powers the Ghostship is in major need of repair, and until it gets it, this ship is going nowhere.`,
                        ],
                    ],
                );
            }),
        },
    ],
} satisfies ContentPlugin;
