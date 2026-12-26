import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, goto } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The old pirates drinking in the Rusty Anchor, Port Sarim, since 26 Sep 2005: Ahab, Longbow Ben and Jack Seagull. The
 * words are the OSRS wiki's transcripts (revs 14484435, 14484432, 14484434). Not here: Ahab's eye on his beer, which no
 * one may take, and his answer to a player who owns the Lady Lumbridge (Dragon Slayer).
 *
 * UNVERIFIED (MT-20): no source gives their faces, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;
const PIRATES_TREASURE = 'rs:pirates_treasure';
const GOBLIN_DIPLOMACY = 'rs:goblin_diplomacy';
/** How far Longbow Ben and Jack Seagull hear each other from. */
const EARSHOT = 5;

const completed = (player: Player, quest: string): boolean => player.getQuest(quest).complete;
const isWoman = (player: Player): boolean => player.appearance.gender === 1;

const lookingForFrank = (player: Player): unknown[] =>
    completed(player, PIRATES_TREASURE)
        ? []
        : [
              `I'm looking for Redbeard Frank.`,
              [
                  player => [face, `I'm looking for Redbeard Frank.`],
                  pirate => [face, `Redbeard Frank ye say? He be outside. Says he likes the feel of the wind on his cheeks.`],
                  player => [face, `Thanks.`],
              ],
          ];

const whereToAsk = (player: Player): string => {
    const treasure = !completed(player, PIRATES_TREASURE);
    const goblins = !completed(player, GOBLIN_DIPLOMACY);
    if (treasure && goblins) {
        return `Nay, but the barkeep hears most of the news around here. Or Redbeard Frank, he's often spoken of buried treasure. Perhaps ye should be asking them for quests.`;
    }
    if (treasure) {
        return `Nay, but Redbeard Frank has often spoken of buried treasure. Perhaps ye should be asking him for a quest.`;
    }
    if (goblins) {
        return `Nay, but the barkeep hears most of the news around here. Perhaps ye should be asking him for a quest.`;
    }
    return `Nay, I've nothing for ye to do. But I hear there's an old landlubber in Draynor Village who's always a-looking for a lively ${isWoman(player) ? 'lass' : 'lad'} to do him a favour.`;
};

const anyQuests = (player: Player): unknown[] => [
    `Have you got any quests I could do?`,
    [player => [face, `Have you got any quests I could do?`], pirate => [face, whereToAsk(player)], player => [face, `Thanks.`]],
];

const ahab: npcInteractionActionHandler = async ({ player, npc }) => {
    const choices = [
        ...lookingForFrank(player),
        `Arrr!`,
        [player => [face, `Arrr!`], pirate => [face, `Arrr, matey!`], goto('tag_AHAB_CHOICES')],
        `Are you going to sit there all day?`,
        [
            player => [face, `Are you going to sit there all day?`],
            pirate => [face, `Aye, I am. I canna walk, ye see.`],
            player => [face, `What's stopping you from walking?`],
            pirate => [face, `Arrr, I 'ave only the one leg! I lost its twin when my last ship went down.`],
            player => [face, `But I can see both your legs!`],
            pirate => [
                face,
                `Nay, young ${isWoman(player) ? 'lassie' : 'laddie'}, this be a false leg. For years I had me a sturdy wooden peg-leg, but now I wear this dainty little feller.`,
            ],
            pirate => [face, `Yon peg-leg kept getting stuck in the floorboards.`],
            player => [face, `Right...`],
            pirate => [
                face,
                `Perhaps a ${isWoman(player) ? 'bonnie young lassie' : 'bright young laddie'} like yerself would like to help me? I be needing another ship to go a-hunting my enemy.`,
            ],
            player => [face, `Hmmm. And can you afford another ship?`],
            pirate => [face, `Nay, I have nary a penny to my name. All my worldly goods went down with me old ship.`],
            player => [face, `So you're actually asking me to give you a free ship.`],
            pirate => [face, `Arrr! Would ye be so kind?`],
            player => [face, `No I jolly well wouldn't!`],
            pirate => [face, `Arrr.`],
        ],
        `Do you want to trade?`,
        [
            player => [face, `Do you have anything for trade?`],
            pirate => [face, `Nothin' at the moment, but then again the Customs Agents are on the warpath right now.`],
        ],
    ];
    await dialogue([player, { npc, key: 'pirate' }], [pirate => [face, `Arrr, matey!`], (options, tag_AHAB_CHOICES) => choices]);
};

const BEN = 'rs:longbow_ben';
const JACK = 'rs:jack_seagull';

const ALONE: Record<string, DialogueTree> = {
    [BEN]: [
        player => [face, `Why are you called Longbow Ben?`],
        pirate => [face, `Arrr, that's a strange yarn.`],
        pirate => [face, `I was to be marooned, ye see. A scurvy troublemaker had taken my ship, and he put me ashore on a little island.`],
        player => [face, `Gosh, how did you escape?`],
        pirate => [
            face,
            `Arrr, ye see, he made one mistake! Before he sailed away, he gave me a bow and one arrow so that I wouldn't have to die slowly.`,
        ],
        pirate => [face, `So I shot him and took my ship back.`],
        player => [face, `Right...`],
    ],
    [JACK]: [player => [face, `What are you doing here?`], pirate => [face, `Drinking.`], player => [face, `Fair enough.`]],
};
const ASK_ALONE: Record<string, string> = {
    [BEN]: `Why are you called Longbow Ben?`,
    [JACK]: `What are you doing here?`,
};

const benAndJack: npcInteractionActionHandler = async ({ player, npc }) => {
    const mate = npc.key === BEN ? JACK : BEN;
    const other = activeWorld.findNearbyNpcs(npc.position, EARSHOT * 2 + 1, npc.instance.instanceId).find(({ key }) => key === mate);
    // UNVERIFIED (MT-21): the wiki has their quarrel as an alternative and does not say how often; half the time here.
    // Recordings of a few talks with either would settle it.
    if (other && randomBetween(0, 1) === 0) {
        const [ben, jack] = npc.key === BEN ? [npc, other] : [other, npc];
        await dialogue(
            [player, { npc: ben, key: 'ben' }, { npc: jack, key: 'jack' }],
            [
                jack => [face, `Arrr, matey!`],
                ben => [face, `Yo ho ho!`],
                player => [face, `So are you pirates?`],
                ben => [face, `Aye ${isWoman(player) ? 'lassie' : 'laddie'}, that we are.`],
                jack => [face, `Aye, that we be.`],
                ben => [face, `Nay, always ye say it wrong! Tis 'we are', not 'we be'.`],
                jack => [face, `I be a pirate, not a scurvy schoolmaster!`],
                ben => [face, `Ye be a fool, and a disgrace to piracy.`],
                jack => [face, `Now ye be saying 'be' too!`],
                ben => [face, `Arrr! Tis thy fault.`],
                player => [face, `I think I'll leave you two to sort it out.`],
            ],
        );
        return;
    }
    await dialogue(
        [player, { npc, key: 'pirate' }],
        [
            pirate => [face, `Arrr, matey!`],
            options => [...lookingForFrank(player), ASK_ALONE[npc.key], ALONE[npc.key], ...anyQuests(player)],
        ],
    );
};

export default {
    pluginId: 'rs:rusty_anchor_regulars',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:ahab', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: ahab },
        { type: 'npc_interaction', npcs: [BEN, JACK], options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: benAndJack },
    ],
};
