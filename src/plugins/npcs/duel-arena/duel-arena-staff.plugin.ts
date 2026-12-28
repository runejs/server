import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hitpointsOf, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { closeSkillcapeSale, isMaster } from '@plugins/items/capes/skillcape-sale';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Duel Arena's staff: the nurses A'abla and Sabreen, Jaraah the surgeon, Mubariz at the information kiosk and Fadli
 * the banker. OSRS rewrote the arena in 2022 and its 2020 transcripts already carry OSRS's own changes, so each is the
 * transcripts' first revision put right by research (needs-source NS-46 to NS-48), the moods Lost City 377's scripts':
 *
 * - The nurses and Jaraah (Transcript:A'abla 11236716, Jaraah 11236701 = heal.rs2, jaraah.rs2): a heal of a fifth of
 *   the player's hitpoints plus two (OSRS's rule; Lost City's fixed 12 is the same rule at 50), with the pickpocket
 *   animation (881), the heal sound and "You feel a little better.", by talk or by the Heal option; a player at full
 *   hitpoints "looks healthy". The nurses' "Hi. How can I help?" is the transcript's (Lost City: "...help you?").
 * - Surgeon General Tafani talks and heals as the nurses do (Transcript:Surgeon General Tafani 11236694), and sells the Skillcape
 *   of Hitpoints to those with 99.
 * - Mubariz (Transcript:Mubariz 11236735): his stake answer is 2009scape's older text, "offer items as a stake" with no
 *   platinum or tax (platinum is not in the 435 cache), and his duels still go by a "Duel-with option" (NS-47).
 * - Fadli (Transcript:Fadli 11310143): its choices but for the collection box, which is 2015's, "I should be winning
 *   duels in an arena! I'm the best warrior in Al Kharid!", and his rotten fruit with no members'
 *   gate (NS-48). His Bank and Buy options are the bank's and fadli.plugin's.
 */
const PICKPOCKET = 881;
const TAFANI = 'rs:surgeon_general_tafani';

const heal = async (player: Player, npc: Npc, key: string, before?: string): Promise<void> => {
    if (hitpointsOf(player) >= maxHitpointsOf(player)) {
        await dialogue([player, { npc, key }], [healer => [Mood.neutral, `You look healthy to me!`]]);
        return;
    }
    if (before) {
        const finished = await dialogue([player, { npc, key }], [healer => [Mood.neutral, before]]);
        if (finished === false) {
            return;
        }
    }
    npc.playAnimation(PICKPOCKET);
    // UNVERIFIED (MT-64), heard in no recording and on no film: heal by Lost City 377 alone.
    player.playSound('rs:sound/heal');
    const most = maxHitpointsOf(player);
    setHitpoints(player, Math.min(most, hitpointsOf(player) + Math.floor(most / 5) + 2));
    player.sendMessage('You feel a little better.');
};

/** Word for word on film, 17 December 2007 (MuGEDk6uqBA, 0:44). UNVERIFIED (MR-36): the faces, which no recording has for her. */
const sellCape = async (player: Player, npc: Npc): Promise<void> => {
    let pays = false;
    await dialogue(
        [player, { npc, key: 'tafani' }],
        [
            player => [Mood.quiz, `Can I buy a Skillcape of Hitpoints from you?`],
            tafani => [
                Mood.neutral,
                `Why, certainly my friend. However, owning such an item makes you part of an elite group and that privilege will cost you 99000 coins.`,
            ],
            options => [
                `Sorry, that's much too pricey.`,
                [
                    player => [Mood.neutral, `Sorry, that's much too pricey.`],
                    tafani => [Mood.neutral, `I'm sorry you feel that way. Still if you change your mind...`],
                ],
                `Sure, that's not too expensive for such a magnificent cape.`,
                [player => [Mood.happy, `Sure, that's not too expensive for such a magnificent cape.`], execute(() => (pays = true))],
            ],
        ],
    );
    if (pays) {
        await closeSkillcapeSale(player, npc, {
            skill: 'hitpoints',
            hood: 'rs:hitpoints_hood',
            farewell: `Wear this cape in good health, my friend.`,
        });
    }
};

const nurse: npcInteractionActionHandler = async ({ player, npc }) => {
    let heals = false;
    let wantsCape = false;
    const sellsCape = npc.key === TAFANI && isMaster(player, 'hitpoints');
    await dialogue(
        [player, { npc, key: 'healer' }],
        [
            player => [Mood.neutral, `Hi!`],
            // Both games' words, so of August 2007 or before (RuneScape's transcript of Tafani, Old School's of Sabreen); Lost City has "...help you?"
            healer => [Mood.neutral, `Hi. How can I help?`],
            options => [
                `Can you heal me?`,
                [player => [Mood.neutral, `Can you heal me?`], execute(() => (heals = true))],
                `Do you see a lot of injured fighters?`,
                [
                    player => [Mood.neutral, `Do you see a lot of injured fighters?`],
                    healer => [
                        Mood.neutral,
                        `Yes I do. Thankfully we can cope with almost anything. Jaraah really is a wonderful surgeon, his methods are a little unorthodox but he gets the job done.`,
                    ],
                    healer => [Mood.neutral, `I shouldn't tell you this but his nickname is 'The Butcher'.`],
                    player => [Mood.neutral, `That's reassuring.`],
                ],
                `Do you come here often?`,
                [
                    player => [Mood.neutral, `Do you come here often?`],
                    healer => [Mood.neutral, `I work here, so yes!`],
                    healer => [Mood.neutral, `You're silly!`],
                ],
                ...(sellsCape ? [`Can I buy a Skillcape of Hitpoints from you?`, [execute(() => (wantsCape = true))]] : []),
            ],
        ],
    );
    if (heals) {
        await heal(player, npc, 'healer', `Of course!`);
    }
    if (wantsCape) {
        await sellCape(player, npc);
    }
};

const jaraah: npcInteractionActionHandler = async ({ player, npc }) => {
    let heals = false;
    await dialogue(
        [player, { npc, key: 'healer' }],
        [
            player => [Mood.neutral, `Hi!`],
            healer => [Mood.neutral, `What? Can't you see I'm busy?!`],
            options => [
                `Can you heal me?`,
                [player => [Mood.neutral, `Can you heal me?`], execute(() => (heals = true))],
                `You must see some gruesome things?`,
                [
                    player => [Mood.neutral, `You must see some gruesome things?`],
                    healer => [
                        Mood.neutral,
                        `It's a gruesome business and with the tools they give me it gets more gruesome before it gets better!`,
                    ],
                ],
                `Why do they call you 'The Butcher'?`,
                [
                    player => [Mood.neutral, `Why do they call you 'The Butcher'?`],
                    healer => [Mood.neutral, `'The Butcher'?`],
                    healer => [Mood.neutral, `Ha!`],
                    healer => [Mood.neutral, `Would you like me to demonstrate?`],
                    player => [Mood.neutral, `Er...I'll give it a miss, thanks.`],
                ],
            ],
        ],
    );
    if (heals) {
        await heal(player, npc, 'healer', `Okay, this will hurt you more than it will me.`);
    }
};

const MUBARIZ: DialogueTree = [
    player => [Mood.neutral, `Hi!`],
    mubariz => [Mood.neutral, `Welcome to the Duel Arena!`],
    player => [Mood.neutral, `Thanks! I need some information.`],
    mubariz => [Mood.neutral, `What would you like to know?`],
    options => [
        `What is this place?`,
        [
            player => [Mood.neutral, `What is this place?`],
            mubariz => [
                Mood.neutral,
                `The Duel Arena has six duel arenas where you can fight other players in a controlled environment. We have our own dedicated hospital where we guarantee to put you back together, even if you lose.`,
            ],
            mubariz => [Mood.neutral, `Inbetween the arenas are walkways where you can watch the fights and challenge other players.`],
            player => [Mood.neutral, `Sounds great. Thanks!`],
            mubariz => [Mood.neutral, `See you in the arenas!`],
        ],
        `How do I challenge someone to a duel?`,
        [
            player => [Mood.neutral, `How do I challenge someone to a duel?`],
            mubariz => [
                Mood.neutral,
                `When you go to the arena you'll go up an access ramp to the walkways that overlook the duel arenas. From the walkways you can watch the duels and challenge other players.`,
            ],
            mubariz => [
                Mood.neutral,
                `You'll know you're in the right place as you'll have a Duel-with option when you right-click a player.`,
            ],
            player => [Mood.neutral, `I'm there!`],
        ],
        `What kind of options are there?`,
        [
            player => [Mood.neutral, `What kind of options are there?`],
            mubariz => [
                Mood.neutral,
                `You and your opponent can offer items as a stake. If you win, you recieve what your opponent staked, but if you lose, your opponent will get whatever items you staked.`,
            ],
            mubariz => [
                Mood.neutral,
                `You can choose to use rules to spice things up a bit. For instance if you both agree to use the 'No Magic' rule then neither player can use magic to attack the other player. The fight will be restricted to ranging and`,
            ],
            mubariz => [Mood.neutral, `melee only.`],
            mubariz => [Mood.neutral, `The rules are fairly self-evident with lots of different combinations for you to try out!`],
            player => [Mood.neutral, `Cool! Thanks!`],
        ],
        `This place looks really old, where did it come from?`,
        [
            player => [Mood.neutral, `This place looks really old, where did it come from?`],
            mubariz => [
                Mood.neutral,
                `The archaeologists that are excavating the area east of Varrock have been working on this site as well. From these cliffs they uncovered this huge building. The experts think it may date back to the second age!`,
            ],
            mubariz => [
                Mood.neutral,
                `Now that the archaeologists have moved out, a group of warriors, headed by myself, have bought the land and converted it to a set of duel arenas. The best fighters from around the world come here to fight!`,
            ],
            player => [Mood.neutral, `I challenge you!`],
            mubariz => [Mood.neutral, `Ho! Ho! Ho!`],
        ],
    ],
];

const mubariz: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'mubariz' }], MUBARIZ);
};

const fadli: npcInteractionActionHandler = async ({ player, npc }) => {
    let next: 'bank' | 'shop' | null = null;
    await dialogue(
        [player, { npc, key: 'fadli' }],
        [
            player => [Mood.neutral, `Hi.`],
            fadli => [Mood.neutral, `What?`],
            options => [
                `What do you do?`,
                [
                    player => [Mood.neutral, `What do you do?`],
                    fadli => [
                        Mood.neutral,
                        `You can store your stuff here if you want. You can dump anything you don't want to carry whilst you're fighting duels and then pick it up again on the way out.`,
                    ],
                    fadli => [Mood.neutral, `To be honest I'm wasted here.`],
                    // UNVERIFIED (NS-48): in OSRS's later transcript, Lost City and 2009scape, not in OSRS's of 2020. A 2006-07
                    // screenshot would settle it.
                    fadli => [Mood.neutral, `I should be winning duels in an arena! I'm the best warrior in Al Kharid!`],
                    player => [Mood.neutral, `Easy, tiger!`],
                ],
                `What is this place?`,
                [
                    player => [Mood.neutral, `What is this place?`],
                    fadli => [Mood.neutral, `Isn't it obvious?`],
                    fadli => [Mood.neutral, `This is the Duel Arena...duh!`],
                ],
                `I'd like to access my bank, please.`,
                [
                    player => [Mood.neutral, `I'd like to access my bank, please.`],
                    fadli => [Mood.neutral, `Sure.`],
                    execute(() => (next = 'bank')),
                ],
                `Do you watch any matches?`,
                [
                    player => [Mood.neutral, `Do you watch any matches?`],
                    fadli => [Mood.neutral, `When I can.`],
                    fadli => [Mood.neutral, `Most aren't any good so I throw rotten fruit at them!`],
                    player => [Mood.neutral, `Heh. Can I buy some?`],
                    fadli => [Mood.neutral, `Sure.`],
                    execute(() => (next = 'shop')),
                ],
            ],
        ],
    );
    if (next === 'bank') {
        openBankInterface({ player } as Parameters<typeof openBankInterface>[0]);
    } else if (next === 'shop') {
        findShop('rs:duel_rotten_fruit')?.open(player);
    }
};

const healOption: npcInteractionActionHandler = async ({ player, npc }) => {
    await heal(player, npc, 'healer');
};

export default {
    pluginId: 'rs:duel_arena_staff',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ['rs:a_abla', 'rs:sabreen', 'rs:surgeon_general_tafani'],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: nurse,
        },
        { type: 'npc_interaction', npcs: 'rs:jaraah', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: jaraah },
        {
            type: 'npc_interaction',
            npcs: ['rs:a_abla', 'rs:sabreen', 'rs:jaraah', 'rs:surgeon_general_tafani'],
            options: 'heal',
            walkTo: true,
            handler: healOption,
        },
        { type: 'npc_interaction', npcs: 'rs:mubariz', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: mubariz },
        { type: 'npc_interaction', npcs: 'rs:fadli', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: fadli },
    ],
};
