import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Appearance } from '@engine/world/actor/player/player-data';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { ofTheOtherGender } from './gender-kits';
import { type PickerScreen, inARow, openPicker, pickerHooks } from './picker';

/**
 * The Make-over mage south-west of Falador: another skin colour or gender for 3000 coins, and since 28 Mar 2006 a copy
 * of the mage's amulet for 100. The makeover's words, moods and price are Lost City 377's makeover_mage.rs2 (from a
 * video); the amulet's are the OSRS wiki's Transcript:Makeover Mage (rev 15347433), where it has swapped the two refusals
 * that 2009scape and the RS3 wiki have the right way round. A makeover voucher, from Recruitment Drive, is not built.
 *
 * Since 26 Sep 2005 the mage changes too, between two NPCs (599 and 2676): rsprox recording 469 (12 Sep 2025) shows the
 * spell, two ticks to the change, what each says as they appear, and 401 ticks from spell to spell, three times over. In
 * recording 1552 the mage casts no spell while a player is choosing a makeover, but as soon as they have gone. OSRS goes
 * back to the makeover after the amulet, for nothing; RS3 and 2009scape stop there, and so does this.
 */
const PETE = 'rs:make_over_mage';
const PETA = 'rs:make_over_mage:2676';
const AMULET = 'rs:yin_yang_amulet';
const AMULET_PRICE = 100;
const PRICE = 3000;
/** Lost City's npc_find(coord, makeover_mage, 5): the mage looks the player over only when still about. */
const CHECKING_RANGE = 5;

/** Jagex's human_castentangle_staff and curse_impact, both in the 435 cache. */
const SPELL = { animation: 1161, graphic: { id: 110, height: 124, delay: 15 } };
const SPELL_TICKS = 2;
const TICKS_BETWEEN_SPELLS = 401;

const GENDER_VARP = 261;
const SKIN_VARP = 262;
const SCREEN: PickerScreen = {
    widget: 205,
    confirm: 88,
    choices: [
        // The words and the pictures, for the man and for the woman
        { varp: GENDER_VARP, buttons: new Map([[101, 1], [103, 2], ...inARow(112, 2)]) },
        { varp: SKIN_VARP, buttons: new Map(inARow(93, 8)) },
    ],
};

/** Who last had business with a mage, who casts no spell while they still have a box or a screen open. */
const customers = new WeakMap<Npc, Player>();

const isServing = (mage: Npc): boolean => {
    const customer = customers.get(mage);
    return !!customer?.interfaceState.widgetOpen() && customer.position.distanceBetween(mage.position) <= CHECKING_RANGE;
};

const lookOver = async (player: Player, mage: Npc): Promise<void> => {
    if (!mage.exists || mage.position.distanceBetween(player.position) > CHECKING_RANGE) {
        return;
    }
    const outcomes: DialogueTree[] = [
        [
            mage => [Mood.shock, `Whew! That was lucky!`],
            player => [Mood.neutral, `What was?`],
            mage => [Mood.happy, `Nothing! It's all fine! You seem alive anyway!`],
        ],
        [mage => [Mood.shock, `Woah!`], player => [Mood.quiz, `What?`], mage => [Mood.shock, `You still look human!`]],
        [
            mage => [Mood.quiz, `Hmm... you didn't feel any unexpected growths anywhere around your head just then did you?`],
            player => [Mood.quiz, `Uh... no...?`],
            mage => [Mood.happy, `Good, good! I was worried for a second there!`],
        ],
        [mage => [Mood.happy, `Two arms... two legs... one head... it seems that spell finally worked okay!`]],
    ];
    await dialogue(
        [player, { npc: mage, key: 'mage' }],
        [...outcomes[randomBetween(0, outcomes.length - 1)], player => [Mood.confused, `Uh... Thanks, I guess.`]],
    );
};

const makeOver =
    (player: Player, mage: Npc) =>
    async ([gender, skin]: number[]) => {
        const changesGender = gender - 1 !== player.appearance.gender;
        if (!changesGender && skin === 0) {
            // UNVERIFIED (MT-19): today's OSRS, as Lost City has it. A recording from 2006 would settle it.
            player.sendMessage(`You haven't changed anything.`);
            return;
        }
        player.interfaceState.closeAllSlots();
        if (coinsHeld(player) < PRICE) {
            return;
        }
        payCoins(player, PRICE);
        const appearance: Appearance = changesGender ? ofTheOtherGender(player.appearance) : { ...player.appearance };
        if (skin > 0) {
            appearance.skinColor = skin - 1;
        }
        player.appearance = appearance;
        player.updateFlags.appearanceUpdateRequired = true;
        await lookOver(player, mage);
    };

const talk: npcInteractionActionHandler = async ({ player, npc: mage }) => {
    customers.set(mage, player);
    const participants = [player, { npc: mage, key: 'mage' }];
    let agreed = false;
    let wantsAmulet = false;
    const doIt: DialogueTree = [
        player => [Mood.happy, `Sure. Do it.`],
        ...(coinsHeld(player) < PRICE
            ? // UNVERIFIED (MT-19): Lost City's words; 2009scape's are others. A recording from 2006 would settle it.
              [mage => [Mood.happy, `Great. Come back with 3000 coins, and I'll get started.`]]
            : [
                  mage => [
                      Mood.happy,
                      `You of course agree that if by some accident you are turned into a frog you have no rights for compensation or refund.`,
                  ],
                  execute(() => (agreed = true)),
              ]),
    ];
    const noThanks: DialogueTree = [
        player => [Mood.angry, `No thanks. I'm happy as Saradomin made me.`],
        mage => [Mood.sad, `Ehhh... suit yourself.`],
    ];
    await dialogue(participants, [
        mage => [
            Mood.happy,
            `Hello there! I am known as the make-over mage! I have spent many years researching magics that can change your physical appearance!`,
        ],
        mage => [
            Mood.happy,
            `I can alter your physical form for a small fee of only 3000 gold coins! Would you like me to perform my magics upon you?`,
        ],
        options => [
            `Tell me more about this 'make-over'.`,
            [
                player => [Mood.quiz, `Tell me more about this 'make-over'.`],
                mage => [
                    Mood.happy,
                    `Why, of course! Basically, and I will try and explain this so that you will understand it correctly,`,
                ],
                mage => [Mood.happy, `I use my secret magical technique to melt your body down into a puddle of its elements.`],
                mage => [Mood.happy, `When I have broken down all trace of your body, I then rebuild it into the form I am thinking of!`],
                mage => [Mood.confused, `Or, you know, somewhere vaguely close enough anyway.`],
                player => [Mood.quiz, `Uh... that doesn't sound particularly safe to me...`],
                mage => [Mood.happy, `It's as safe as houses! Why, I have only had thirty-six major accidents this month!`],
                mage => [Mood.quiz, `So what do you say? Feel like a change? It's only 3000 coins.`],
                options => [`Sure. Do it.`, doIt, `No thanks.`, noThanks],
            ],
            `Sure. Do it.`,
            doIt,
            `Cool amulet! Can I have one?`,
            [
                player => [Mood.happy, `Cool amulet! Can I have one?`],
                mage => [
                    Mood.happy,
                    `No problem, but please remember that the amulet I will sell you is only a copy of my own. It contains no magical powers, and as such will only cost you 100 coins.`,
                ],
                ...(coinsHeld(player) < AMULET_PRICE
                    ? [player => [Mood.sad, `Oh, I don't have enough money for that.`]]
                    : [
                          options => [
                              `Sure, here you go.`,
                              [player => [Mood.happy, `Sure, here you go.`], execute(() => (wantsAmulet = true))],
                              `No way! That's far too expensive.`,
                              [
                                  player => [Mood.shock, `No way! That's far too expensive.`],
                                  mage => [Mood.neutral, `That's fair enough, my jewellery is not to everyone's taste.`],
                              ],
                          ],
                      ]),
            ],
            `No thanks.`,
            noThanks,
        ],
    ]);
    if (agreed) {
        openPicker(player, SCREEN, [player.appearance.gender + 1, 0], makeOver(player, mage));
    } else if (wantsAmulet && coinsHeld(player) >= AMULET_PRICE) {
        // The slot of the last hundred coins is room enough
        if (player.inventory.getOpenSlotCount() === 0 && coinsHeld(player) !== AMULET_PRICE) {
            await dialogue(participants, [player => [Mood.neutral, `I don't have room to hold it. Maybe another time.`]]);
            return;
        }
        payCoins(player, AMULET_PRICE);
        player.giveItem(gameId(AMULET));
        await dialogue(participants, [item => [AMULET, `You receive an amulet in exchange for 100 coins.`]]);
    }
};

/** Resolves after `ticks` of the mage's turns, or false once the mage has left the world. */
const wait = async (mage: Npc, ticks: number): Promise<boolean> => {
    try {
        await mage.tickQueue.requestTicks({ ticks, pausable: true });
    } catch {
        return false;
    }
    return mage.exists;
};

const changeForEver: npcInitActionHandler = ({ npc: mage }) => {
    const run = async (): Promise<void> => {
        while (await wait(mage, TICKS_BETWEEN_SPELLS - SPELL_TICKS)) {
            while (isServing(mage)) {
                if (!(await wait(mage, 1))) return;
            }
            mage.playAnimation(SPELL.animation);
            mage.playGraphics(SPELL.graphic);
            if (!(await wait(mage, SPELL_TICKS))) return;
            const becomesWoman = mage.key === PETE;
            mage.changeType(becomesWoman ? PETA : PETE);
            mage.say(becomesWoman ? 'Ooh!' : 'Ahah!');
        }
    };
    run();
};

export default {
    pluginId: 'rs:make_over_mage',
    hooks: [
        { type: 'npc_init', npcs: [PETE, PETA], handler: changeForEver },
        { type: 'npc_interaction', npcs: [PETE, PETA], options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
        ...pickerHooks(SCREEN),
    ],
};
