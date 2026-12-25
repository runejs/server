import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin, PluginHook } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { FULL, VILLAGERS, type Villager, cleanupOf, hasSticks, spendFavour } from './favour';
import { offerMachetes } from './machete-deal';
import { tellOfWork } from './murcaily';
import { PARCELS, runParcelService, sendParcel } from './parcels';
import { type Talk, asks, box, choose, say, says } from './talk';

/**
 * The ten who came back to Tai Bwo Wannai, and what each says of themselves: the OSRS wiki's transcripts. Whoever has favour, and finds one
 * with sticks in hand, is paid by a word; the first payment is Murcaily's, for the fence. Both ways of paying, and the box with what is
 * got and left, are on film (BnpIKA5_dXQ, 13 March 2007, 4:25 to 6:40).
 *
 * UNVERIFIED (CW-101): how large a share of the favour a villager takes: on film 108 of 1,000, 90 of 892, 81 of 802, 40 of 721 and 86 of
 * 681, here anything between the least and the most of those; how much more the villagers' own clothes bring ("a larger percentage":
 * Jagex, article 1987); and what is said to one who asks with no favour left, which is what one hears who was just paid. A film with the
 * clothes on, and one without any favour, would settle them.
 */
const SHARE: [least: number, most: number] = [55, 126];
const SHARE_OF = 1000;
const CLOTHES = [
    ['rs:tribal_top', 'rs:tribal_top:6351', 'rs:tribal_top:6361', 'rs:tribal_top:6371'],
    ['rs:villager_robe', 'rs:villager_robe:6353', 'rs:villager_robe:6363', 'rs:villager_robe:6373'],
    ['rs:villager_hat', 'rs:villager_hat:6355', 'rs:villager_hat:6365', 'rs:villager_hat:6375'],
    ['rs:villager_sandals', 'rs:villager_sandals:6357', 'rs:villager_sandals:6367', 'rs:villager_sandals:6377'],
    ['rs:villager_armband', 'rs:villager_armband:6359', 'rs:villager_armband:6369', 'rs:villager_armband:6379'],
];
const MORE_FOR_EACH = 10;
const STICKS = 'rs:trading_sticks';
const MASKS = ['rs:tribal_mask', 'rs:tribal_mask:6337', 'rs:tribal_mask:6339'];

const GREETING =
    "Hello there...thanks for helping out Trufitus commune with the gods Bwana. We've been able to return to the village thanks to your help.";
const WORKED = "I've been doing some work around the village.";
const WHAT = 'What do you do here?';
const ANYTHING = 'Is there anything interesting to do here?';
const THANKS = 'Ok, thanks.';

const BUSY = [
    "Bwana, if anyone else asks me that question today, I'll explode! Go and ask someone else!",
    "Not that I'm aware of, just sit back and enjoy the sunshine bwana!",
    "Sorry Bwana, I'm already busy, why not go and talk to Murcaily! He's around the village somewhere.",
    "Well, I think that there's some work to be done...perhaps Murcaily can help you. He usually tends to the hardwood grove to the east of Trufitus's hut.",
    "It's just village life as normal around here Bwana, always something interesting to find to occupy your time if you look hard enough.",
];
const FRIGHTENED = [
    'Ahhhhhhhh - Get away from me you beast!',
    "Waahhhhh! - It's da evil broodoo beast come ta eat my very soul!",
    "Ahhhhhhhh - It's a monster!",
    'Ahhhhhhhh!!',
];
const oneOf = (lines: string[]): string => lines[randomBetween(0, lines.length - 1)];

const shareFor = (player: Player): number => {
    const worn = CLOTHES.filter(colours => colours.some(key => player.isItemEquipped(key))).length;
    return randomBetween(...SHARE) + worn * MORE_FOR_EACH;
};

const pay = async (talk: Talk, villager: Villager, line: string): Promise<void> => {
    const { player } = talk;
    if (!(await say(talk, says(line)))) {
        return;
    }
    const cleanup = cleanupOf(player);
    const sticks = Math.max(1, Math.floor((cleanup.points * shareFor(player)) / SHARE_OF));
    if (cleanup.points < sticks || !hasSticks(player, villager)) {
        return;
    }
    spendFavour(player, villager, sticks);
    cleanup.paid = true;
    giveOrDrop(player, { itemId: gameId(STICKS), amount: sticks });
    await box(talk, STICKS, `You get ${sticks} trading sticks. Your remaining favour totals ${cleanup.points}.`);
};
const mayBePaid = (player: Player, villager: Villager): boolean => {
    const { mended, paid, points } = cleanupOf(player);
    return !!mended && (!!paid || villager === 'murcaily') && points > 0 && hasSticks(player, villager);
};

const sharimika = async (talk: Talk): Promise<boolean> => {
    await say(
        talk,
        says(
            "I's not doing a great deal now Bwana, as I'm no spring chicken. I do my fair share around the village bwana, though, I could tell you a thing or two about the jungle slashing.",
        ),
    );
    if ((await choose(talk, 'Ok, tell me about jungle slashing!', 'Previous questions.')) !== 'Ok, tell me about jungle slashing!') {
        return true;
    }
    await say(
        talk,
        asks('Ok, tell me about jungle slashing!'),
        says(
            "Ok Bwana, I will! To begin with you'll need a machete in order to hack your way through the jungle. There are some better gem edged weapons which you may be able to purchase from Gabooty.",
        ),
        says(
            'Safta Doc makes them for him. You should be aware that hacking away at the jungle is not without its dangers though Bwana. Many times you may find some scary creatures lurking inside.',
        ),
        asks('What sort of creatures?'),
        says(
            'Ok, to start with there are spiders! These are pretty tough but if you defeat it, you can get a good meal from it, if you know how to cook it that is. My wife cooks them to a turn - Mmmm, delicious.',
        ),
        asks('Ok go on!'),
        says(
            "Yes Bwana, of course. Then there are snakes...these are dangerous because they're poisonous - so be prepared! However, they're not without their uses. A bush snake is large enough to have a useful hide.",
        ),
        says(
            "Once the hide is tanned you get a snakeskin and you're able to make things from it, the same way that mainlanders use normal leather! However, it's actually still quite small.",
        ),
        says('You may need several skins in order to make something useful.'),
        asks('Hmm, sounds interesting!'),
        says(
            "Then there are giant mosquitoes bwana, they're fast and agile. You'll need to be quick if you're to hit them at all! However, it certainly does train your reactions. They're not very tough, just difficult to hit.",
        ),
        says("I also believe that their proboscis is useful in someway, I believe Timfraku's sons sometimes use them for hunting."),
        asks('Ok, that sounds helpful...anything else?'),
        says(
            "Yes Bwana, much much more! What next...Oh yes, the tribesmen...you've probably seen them scouting around the village, sometimes sneaking inside the enclosure to steal our chickens!",
        ),
        says(
            'They sometimes hide in the jungle bushes waiting for an opportunity to strike when we least expect it! Take care Bwana, these treacherous jungle natives use poison on their spears!',
        ),
        asks("Right Ok, good advice... 'poison on spears....' Anything else I should know about?"),
        says(
            'Yes Bwana... and this is serious... The jungle is very ancient and many unspeakable acts have been witnessed on these lands. Bizarre supernatural curses were placed on criminals and then they were buried alive!',
        ),
        says(
            "These strange creatures have the curse of the Broodoo on them! They'll rise from their grave with their heads in their chests and move like crazy spirits of the afterlife.",
        ),
        says(
            "If they're disturbed they will attack anything in the area with their magical abilities! They suffer little from being attacked as they seem to be protected by some form of defence.",
        ),
        says(
            'However... it is said that the means of their death provides the clue to their destruction. So far three distinct Broodoo have been identified. The Broodoo with a green hued skin is said to have died from poison.',
        ),
        says('There is a broodoo of yellow hue and a pale skinned broodoo, but little is known of these two!'),
        asks('Erk! Well that sounds pretty scary!'),
        says('Yes Bwana...'),
        asks('Ok, thanks a lot....'),
        says("Wait Bwana, there's more!"),
        asks('More... Blimey! Ok carry on...'),
        says(
            "Some of the local villagers have found strange plants which grow here-abouts. If you cut away at the jungle and find one, it's considered a blessing, though the useful part of the plant is usually buried underground.",
        ),
        says(
            'And also, you may find an uncommon rock type which is impregnated with mineral wealth! Well that concludes all the help I can give you regarding the jungle in Tai Bwo Wannai!',
        ),
        asks("I have to say, that's quite a lot of information...thanks very much!"),
        says("You're more than welcome bwana!"),
    );
    return false;
};

const mammaBufetta = async (talk: Talk): Promise<boolean> => {
    const YUCK = 'Errrr..yuck, roasted spiders, that sounds gross!';
    const PLEASE = 'Hmm, I guess it could be considered a delicacy, so yes please?';
    const ANOTHER = "I'd like to ask another question.";
    const LEAVE = 'Sorry, I have to go.';
    await say(talk, says("I's been cooking up some roasted spiders....I can show you how to make 'em if you like?"));
    switch (await choose(talk, YUCK, PLEASE, ANOTHER, LEAVE)) {
        case YUCK:
            await say(
                talk,
                asks(YUCK),
                says("Well, you can suit yourself my friend, but I have to tell you they're delicious!"),
                says('Mmmm, mmm, mmmmmm!'),
            );
            return false;
        case PLEASE:
            await say(
                talk,
                asks(PLEASE),
                says('Ok my friend, you simply need to get a suitable stick to skewer the spider carcass on and then roast it on a fire!'),
                asks('What sort of stick and where would I get one?'),
                says(
                    "Well, I prefer to use a skewer stick, you can make one from a thatching spar using a machete. Or, if you're stuck, you could always use an arrow shaft, though they tend to be useless once you've finished eating the spider.",
                ),
                asks('Ok, thanks!'),
            );
            return false;
        case LEAVE:
            await say(talk, asks(LEAVE));
            return false;
        default:
            return true;
    }
};

/** What each answers to "What do you do here?", and whether they are ready for another question then. */
const DOES: Record<Villager, (talk: Talk) => Promise<boolean>> = {
    sharimika,
    mamma_bufetta: mammaBufetta,
    layleen: talk =>
        say(
            talk,
            says(
                "Oh, I just walk around a bit...I have to help my Mum and Dad a lot though because I'm still only young. I'd love to visit the mainland one day though and get out of this boring village.",
            ),
        ),
    karaday: talk => say(talk, says("Oh, I'm a fisherman by trade and I sometimes help out my father, Safta Doc.")),
    safta_doc: offerMachetes,
    gabooty: talk =>
        say(
            talk,
            says(
                "Not much really... I run a local shop which earns me a few trading sticks, but that's about it. I keep myself to myself really.",
            ),
        ),
    fanellaman: talk =>
        say(
            talk,
            says(
                "Ha, well I'm retired now, but in my heyday I was quite the expert fisherman! These days I just help out around the village where I can, my old bones don't allow me to do any more than that.",
            ),
        ),
    jagbakoba: talk =>
        say(
            talk,
            says(
                'Why, it should be clear to even the most ignorant of people that I am a fearless jungle hunter...out of my way you sanitised civilian!',
            ),
        ),
    murcaily: talk =>
        say(
            talk,
            says(
                'Well, I tend the hardwood grove nearby, you can enter if you like and harvest some of the very fine hardwood that grows within.',
            ),
            says(
                "Apart from that I'm a simple Tai Bwo Wannai villager...I like to try and find out what's going on in the mainland and the rest of the known world.",
            ),
        ),
    rionasta: runParcelService,
};

/** Whom each player has met: the greeting is for the first time. */
const MET = 'metInTaiBwoWannai';
const greet = async (talk: Talk, villager: Villager): Promise<boolean> => {
    const met: Villager[] = (talk.player.savedMetadata[MET] ??= []);
    if (met.includes(villager)) {
        return true;
    }
    met.push(villager);
    return say(talk, says(GREETING));
};

const converse = async (talk: Talk, villager: Villager): Promise<void> => {
    const { player } = talk;
    const { cut, mended, paid } = cleanupOf(player);
    if (MASKS.some(mask => player.isItemEquipped(mask))) {
        await say(
            talk,
            says(oneOf(FRIGHTENED)),
            asks(
                "What's the problem....oh, I'm wearing this big scary mask! I'd better take it off before I start talking to the natives.",
            ),
        );
        return;
    }
    if (!(await greet(talk, villager))) {
        return;
    }
    if (villager === 'murcaily') {
        if (mayBePaid(player, villager) && !paid) {
            await pay(
                talk,
                villager,
                "Great, I saw you were fixing the fence earlier, it looks like you've got the hang of this now! Let me give you something for your effort!",
            );
            return;
        }
        if (cut && !mended) {
            await say(
                talk,
                says(
                    "I see that you've been hacking away at the jungle...good, now if you have some thatching spars you can go and fix the fence. It's just to the south near the jungle, again, you'll need a machete for this.",
                ),
            );
        }
    }
    if (mayBePaid(player, villager) && randomBetween(0, 1) === 0) {
        await pay(
            talk,
            villager,
            "Hey, I've seen you working around the village. You've been doing a lot of good work around here for us. Let me give you something for your trouble.",
        );
        return;
    }
    for (;;) {
        const chosen = await choose(talk, WHAT, ANYTHING, ...(mended ? [WORKED] : []), THANKS);
        if (chosen === undefined) {
            return;
        }
        if (chosen === WHAT) {
            await say(talk, asks(WHAT));
            if (!(await DOES[villager](talk))) {
                return;
            }
        } else if (chosen === ANYTHING) {
            await say(talk, asks('Is there anything interesting to do around here?'));
            if (villager !== 'murcaily') {
                await say(talk, says(villager === 'gabooty' ? BUSY[2] : oneOf(BUSY)));
                return;
            }
            if (!(await tellOfWork(talk))) {
                return;
            }
        } else if (chosen === WORKED) {
            await say(talk, asks(WORKED));
            if (mayBePaid(player, villager)) {
                await pay(
                    talk,
                    villager,
                    "Yeah, you've been doing a lot of good work around here. Let me give you something for your time and effort.",
                );
            } else {
                await say(
                    talk,
                    says(
                        "I've already given you some trading sticks and I don't have any more on me at the moment. Why not go and talk to some of the other villagers and get some contributions?",
                    ),
                );
            }
            return;
        } else {
            await say(talk, asks(THANKS));
            return;
        }
    }
};

/** Each villager's two forms in the 435: with sticks in hand, and without. */
const FORMS: Record<Villager, string[]> = {
    sharimika: ['rs:sharimika', 'rs:sharimika:2506'],
    mamma_bufetta: ['rs:mamma_bufetta', 'rs:mamma_bufetta:2509'],
    layleen: ['rs:layleen', 'rs:layleen:2512'],
    karaday: ['rs:karaday', 'rs:karaday:2515'],
    safta_doc: ['rs:safta_doc', 'rs:safta_doc:2518'],
    gabooty: ['rs:gabooty', 'rs:gabooty:2521'],
    fanellaman: ['rs:fanellaman', 'rs:fanellaman:2524'],
    jagbakoba: ['rs:jagbakoba', 'rs:jagbakoba:2527'],
    murcaily: ['rs:murcaily', 'rs:murcaily:2530'],
    rionasta: ['rs:rionasta', 'rs:rionasta:2533'],
};
const talkTo =
    (villager: Villager): npcInteractionActionHandler =>
    ({ player, npc }) =>
        converse({ player, npc }, villager);

const plugin: ContentPlugin = {
    pluginId: 'rs:tai_bwo_cleanup_villagers',
    hooks: [
        { type: 'item_interaction', widgets: PARCELS, handler: sendParcel },
        ...(Object.keys(VILLAGERS) as Villager[]).map(
            (villager): PluginHook => ({
                type: 'npc_interaction',
                npcs: FORMS[villager],
                options: 'talk-to',
                walkTo: true,
                priority: -20,
                mayPass: true,
                handler: talkTo(villager),
            }),
        ),
    ],
};

export default plugin;
