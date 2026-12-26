import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Appearance } from '@engine/world/actor/player/player-data';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { type PickerScreen, inARow, openPicker, pickerHooks } from './picker';

/**
 * Falador's Hairdresser: a haircut for 1000 coins, a woman's for 2000, and a shave for 1000, with the colour thrown in.
 * Lost City 377's hairdresser.rs2, whose haircut is from a video, words, moods and prices; "Very well. Come back if you
 * change your mind." is OSRS's and 2009scape's. The screens are the 435's own, and the styles behind their pictures are
 * the identity kits whose heads the pictures show. Haircuts were made free, and a hat had to come off, only later.
 */
const HAIRDRESSER = 'rs:hairdresser';
/** Lost City's npc_find(coord, hairdresser, 5): he admires his work only when he is still about. */
const ADMIRING_RANGE = 5;

const STYLE_VARP = 261;
const COLOUR_VARP = 262;
const COLOURS = 12;

export interface Service {
    screen: PickerScreen;
    /** The part of the player it changes, and the kit behind each picture, in order. */
    part: 'head' | 'facialHair';
    kits: number[];
    price: number;
    admires: string;
}

const screen = (widget: number, confirm: number, firstStyle: number, styles: number, firstColour: number): PickerScreen => ({
    widget,
    confirm,
    choices: [
        { varp: STYLE_VARP, buttons: new Map(inARow(firstStyle, styles)) },
        { varp: COLOUR_VARP, buttons: new Map(inARow(firstColour, COLOURS)) },
    ],
});

/** What he does; a house's dresser has the same screens (skills/construction/bedroom.plugin.ts). */
export const SERVICES = {
    mansHair: {
        screen: screen(204, 98, 134, 9, 122),
        part: 'head',
        kits: [0, 1, 2, 3, 4, 5, 6, 7, 8],
        price: 1000,
        admires: `Hope you like the new do!`,
    },
    womansHair: {
        screen: screen(203, 99, 136, 10, 124),
        part: 'head',
        kits: [45, 46, 47, 48, 49, 50, 51, 52, 53, 54],
        price: 2000,
        admires: `It really suits you!`,
    },
    shave: {
        screen: screen(199, 104, 139, 8, 127),
        part: 'facialHair',
        kits: [11, 10, 13, 15, 17, 12, 14, 16],
        price: 1000,
        admires: `Mmm... very distinguished!`,
    },
} satisfies Record<string, Service>;

const cut = (player: Player, npc: Npc, service: Service) => async (picked: number[]) => {
    const [style, colour] = picked;
    if (style === 0 || colour === 0) {
        // UNVERIFIED (MT-18): Lost City takes these words from Thessalia's screens. A recording would settle it.
        player.sendMessage('You must make a selection from both categories.');
        return;
    }
    player.interfaceState.closeAllSlots();
    if (coinsHeld(player) < service.price) {
        return;
    }
    payCoins(player, service.price);
    player.appearance = { ...player.appearance, [service.part]: service.kits[style - 1], hairColor: colour - 1 } satisfies Appearance;
    player.updateFlags.appearanceUpdateRequired = true;
    if (npc.exists && npc.position.distanceBetween(player.position) <= ADMIRING_RANGE) {
        await dialogue([player, { npc, key: 'hairdresser' }], [hairdresser => [Mood.happy, service.admires]]);
    }
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const woman = player.appearance.gender === 1;
    let wanted: Service | null = null;
    const serve = (service: Service, offer: string, choose: string): DialogueTree => [
        hairdresser => [Mood.happy, offer],
        ...(coinsHeld(player) < service.price
            ? [
                  player => [Mood.sad, `I don't have ${service.price} gold coins on me...`],
                  hairdresser => [Mood.angry, `Well, come back when you do. I'm not running a charity here!`],
              ]
            : [hairdresser => [Mood.happy, choose], execute(() => (wanted = service))]),
    ];
    const hair = woman ? SERVICES.womansHair : SERVICES.mansHair;
    await dialogue(
        [player, { npc, key: 'hairdresser' }],
        [
            hairdresser => [
                Mood.happy,
                woman
                    ? `Good afternoon madam. In need of a haircut are we?`
                    : `Good afternoon sir. In need of a haircut are we? Perhaps a shave too?`,
            ],
            options => [
                `I'd like a haircut please.`,
                [
                    player => [Mood.happy, `I'd like a haircut please.`],
                    ...serve(
                        hair,
                        `Certainly ${woman ? 'madam' : 'sir'}. I cut ${woman ? `women's` : `men's`} hair at the bargain rate of only ${hair.price} gold coins. I'll even throw in a free recolour!`,
                        `Please select the hairstyle and colour you would like from this brochure.`,
                    ),
                ],
                ...(woman
                    ? []
                    : [
                          `I'd like a shave please.`,
                          [
                              player => [Mood.happy, `I'd like a shave please.`],
                              // UNVERIFIED (MT-18): Lost City makes this offer up after the haircut's; OSRS has only
                              // the brochure. A recording of a shave would settle it.
                              ...serve(
                                  SERVICES.shave,
                                  `Certainly sir. I shave facial hair at the bargain rate of only 1000 gold coins. I'll even throw in a free recolour!`,
                                  `Please select the facial hair you would like from this brochure.`,
                              ),
                          ],
                      ]),
                `No thank you.`,
                [player => [Mood.neutral, `No thank you.`], hairdresser => [Mood.neutral, `Very well. Come back if you change your mind.`]],
            ],
        ],
    );
    if (wanted) {
        openPicker(player, (wanted as Service).screen, [0, 0], cut(player, npc, wanted));
    }
};

export default {
    pluginId: 'rs:hairdresser',
    hooks: [
        { type: 'npc_interaction', npcs: HAIRDRESSER, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
        ...Object.values(SERVICES).flatMap(service => pickerHooks(service.screen)),
    ],
};
