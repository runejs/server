import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { isDone, stateOf, update } from './stages';

/** The grave of Scorpius, his spirit and the dead around it: spirit_of_scorpius.rs2, ghost_grave_of_scorpius.rs2. */
export const GRAVE = 2211;
export const SPIRIT = 'rs:spirit_of_scorpius';
export const GHOST = 'rs:ghost:491';

const UNHOLY_MOULD = 'rs:unholy_mould';
const STRUNG = 'rs:unpowered_symbol';
const BLESSED = 'rs:unholy_symbol';
/** p_delay(5). */
const BLESSES_FOR = 5;

export const readsGrave = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await dialogue([player], [text => `Here lies Scorpius: Only those who have seen beyond the stars may seek his counsel.`]);
};

export const talkToGhost = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const heard = await dialogue([player, { npc, key: 'ghost' }], [ghost => [Mood.angry, `We are waiting for you to join us.`]]);
    if (heard && npc.exists) {
        turnOn(npc, player);
    }
};

const givesMould = (player: Player, line: string) =>
    execute(() => {
        update(player, { hadUnholyMould: true });
        giveOrDrop(player, { itemId: gameId(UNHOLY_MOULD), amount: 1 });
        player.sendMessage(line);
    });

const KILLS: [string, DialogueTree] = [
    `I have come to kill you.`,
    [
        player => [Mood.angry, `I have come to kill you.`],
        spirit => [Mood.neutral, `The might of mortals, to me, is as the dust to the sea.`],
    ],
];

const seeksWisdom = (player: Player): DialogueTree => [
    options => [
        `I seek your wisdom.`,
        [
            player => [Mood.neutral, `I seek your wisdom.`],
            spirit => [Mood.neutral, `Indeed, I feel you have beheld the far places in the heavens.`],
            spirit => [Mood.neutral, `My Lord instructs me to help you.`],
            spirit => [Mood.neutral, `Here is a mould to make a token for our Lord;\na mould for the unholy symbol of Zamorak.`],
            givesMould(player, 'The ghost gives you a casting mould.'),
        ],
        ...KILLS,
    ],
];

const seeksBlessing = (player: Player, blesses: () => void): DialogueTree => {
    if (player.inventory.has(STRUNG)) {
        return [spirit => [Mood.happy, `I see you have the unholy symbol of our Lord.\nI will bless it for you.`], execute(blesses)];
    }
    return player.inventory.has(BLESSED)
        ? [
              spirit => [Mood.happy, `I see you have the unholy symbol of our Lord.\nIt is blessed with the Lord Zamorak's power.`],
              spirit => [Mood.happy, `Come to me when your faith weakens.`],
          ]
        : [spirit => [Mood.angry, `No blessings will be given to those\nwho have no symbol of our Lord's love.`]];
};

const returns = (player: Player, blesses: () => void): DialogueTree => [
    options => [
        `I have come to seek a blessing.`,
        [player => [Mood.neutral, `I have come to seek a blessing.`], ...seeksBlessing(player, blesses)],
        `I need another mould for the unholy symbol.`,
        [
            player => [Mood.neutral, `I need another mould for the unholy symbol.`],
            ...(player.inventory.has(UNHOLY_MOULD)
                ? ([
                      spirit => [Mood.neutral, `One you already have, another is not needed.`],
                      // The spirit's own in Classic; Lost City has it as RuneScape has, whose slip it seems to be
                      player => [Mood.happy, `Leave me be.`],
                  ] as DialogueTree)
                : ([
                      spirit => [
                          Mood.neutral,
                          `To lose an object is easy to replace.\nTo lose the affections of our Lord is impossible to forgive.`,
                      ],
                      givesMould(player, 'The ghost hands you another mould.'),
                  ] as DialogueTree)),
        ],
        ...KILLS,
    ],
];

export const talkToSpirit = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const both = [player, { npc, key: 'spirit' }];
    const greets: DialogueTree = [spirit => [Mood.angry, `Who treads upon my grave?`]];
    if (!isDone(player)) {
        await dialogue(both, [...greets, spirit => [Mood.angry, `How dare you disturb me!`]]);
        return;
    }
    let isBlessed = false;
    const blesses = (): void => {
        if (player.removeFirstItem(STRUNG) === -1) {
            return;
        }
        giveOrDrop(player, { itemId: gameId(BLESSED), amount: 1 });
        player.sendMessage('The ghost mutters in a strange voice.');
        player.sendMessage('The unholy symbol throbs with power.');
        isBlessed = true;
    };
    await dialogue(both, [...greets, ...(stateOf(player).hadUnholyMould ? returns(player, blesses) : seeksWisdom(player))]);
    if (isBlessed && (await waitsThere(player, BLESSES_FOR))) {
        await dialogue(both, [
            spirit => [Mood.neutral, `The symbol of our Lord has been blessed with power!`],
            spirit => [Mood.neutral, `My master calls.`],
        ]);
    }
};
