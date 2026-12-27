import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { bestAxe } from '@plugins/skills/woodcutting/axes';
import { SHAMUS, Stage, setStage, stageOf } from './stages';

/**
 * Shamus the leprechaun and his tree in Lumbridge Swamp: Lost City 377's shamus.rs2 and [oploc1,leprechauntree]. Whoever goes to
 * chop the tree with an axe brings him out, for anybody to catch; he is gone once he has had his say, or after a minute.
 *
 * He is off at once, any way, and off again somewhere else before he gets there; caught, he stands till he is gone. So on ycZSArj7FPE
 * (26 June 2013; 3:26 to 3:39, west and back east), _Vly6Ed2PlE (2:08, east) and twice on N1KQVyVwFyA (1:50 and 2:23, south). Lost City
 * always sends him ten tiles east, and has him walk on as he talks. OSRS recording 3175 (t399 to t499) has him alone for a whole outing: four tiles
 * east, back past the tree and nine north-west, a stand of seven ticks, a few tiles more, eighteen ticks still; caught, he stands, and he is gone
 * a hundred ticks after he came, in the middle of the talk.
 */
const HOME = new Position(3139, 3211, 0);
/**
 * How far from there he goes: his wanderrange in Lost City 377's cache.
 *
 * UNVERIFIED (CQ-91): that it is as far as that: in recording 3175 he is nine tiles off at most. He turns and stands there as any wandering NPC does.
 * Several outings of his, recorded, would settle it.
 */
const ROAMS = 15;
const STAYS_TICKS = 100;
/** npc_find(…, 15, 0): there is only one of him. */
const NEAR_HOME = 15;

const shamusByHisTree = (player: Player): Npc | undefined =>
    activeWorld
        .findNpcsByKey(SHAMUS, player.instance.instanceId)
        .find(npc => npc.exists && Math.max(Math.abs(npc.position.x - HOME.x), Math.abs(npc.position.y - HOME.y)) <= NEAR_HOME);

const comeOut = async (player: Player): Promise<void> => {
    const shamus = await activeWorld.spawnNpc(SHAMUS, HOME.copy(), 'EAST', ROAMS, player.instance, { respawn: false });
    shamus.wanderOff();
    await activeWorld.ticks(STAYS_TICKS);
    if (shamus.exists) {
        shamus.despawn();
    }
};

const chop = async (player: Player): Promise<void> => {
    if (!bestAxe(player)) {
        player.sendMessage('You need an axe to chop down this tree.');
        player.sendMessage('You do not have an axe which you have the level to use.');
        return;
    }
    if (shamusByHisTree(player)) {
        await dialogue(
            [player, { npc: SHAMUS, key: 'shamus' }],
            [shamus => [Mood.angry, `Hey! Yer big elephant! Don't go choppin' down me house, now!`]],
        );
        return;
    }
    void comeOut(player);
};

export const chopHisTree: objectInteractionActionHandler = ({ player }) => chop(player);

/** An axe used on it chops it; a herring gets Lost City 377's line ("This is not the mightiest tree in the forest."). */
export const HERRINGS = ['rs:raw_herring', 'rs:herring'];
export const useOnHisTree: itemOnObjectActionHandler = async ({ player, item }) => {
    if (HERRINGS.some(herring => gameId(herring) === item.itemId)) {
        player.sendMessage('This is not the mightiest tree in the forest.');
        return;
    }
    await chop(player);
};

type Label = 'caught' | 'staff' | 'unsure' | 'again';

const parts = (player: Player, npc: Npc): Parts<Label> => {
    const disappears: DialogueTree = [
        text => `The leprechaun magically disappears.`,
        execute(() => {
            if (npc.exists) {
                npc.despawn();
            }
        }),
    ];
    const caught: DialogueTree = [
        shamus => [
            Mood.angry,
            `Ay yer big elephant! Yer've caught me, to be sure! What would an elephant like yer be wanting wid ol' Shamus then?`,
        ],
    ];
    const stage = stageOf(player);
    return {
        caught: goTo =>
            stage === Stage.notStarted
                ? [
                      ...caught,
                      player => [Mood.confused, `I'm not sure.`],
                      shamus => [Mood.neutral, `Well you'll have to be catchin' me again when yer are, elephant!`],
                      ...disappears,
                  ]
                : stage === Stage.started
                  ? [...caught, ...whereIsZanaris(goTo)]
                  : [...caught, options => [`I'm not sure.`, [goTo('unsure')], `How do I get to Zanaris again?`, [goTo('again')]]],
        staff: () => [
            shamus => [
                Mood.neutral,
                `Oh, was I fergetting to say? Yer need to be carrying a Dramenwood staff to be getting there! Otherwise Yer'll just be ending up in the shed.`,
            ],
            player => [Mood.quiz, `So where would I get a staff?`],
            shamus => [
                Mood.neutral,
                `Dramenwood staffs are crafted from branches of the Dramen tree, so they are. I hear there's a Dramen tree over on the island of Entrana in a cave`,
            ],
            shamus => [
                Mood.neutral,
                `or some such. There would probably be a good place for an elephant like yer to be starting looking I reckon.`,
            ],
            shamus => [
                Mood.neutral,
                `The monks are running a ship from Port Sarim to Entrana, I hear too. Now leave me alone yer elephant!`,
            ],
            execute(() => setStage(player, Stage.spokenToShamus)),
            ...disappears,
        ],
        // OSRS recording 3175 (t593 to t595), words and face
        unsure: () => [
            player => [Mood.confused, `I'm not sure.`],
            shamus => [
                Mood.angry,
                `Ha! Look at yer! Look at the stupid elephant who tries to go catching a leprechaun when he don't even be knowing what he wants!`,
            ],
            ...disappears,
        ],
        again: () => [
            player => [Mood.quiz, `How do I get to Zanaris again?`],
            shamus => [
                Mood.angry,
                `Yer stupid elephant! I'll tell yer again! Yer need to be entering the shed in the middle of the swamp while holding a dramenwood staff! Yer can make the Dramen staff`,
            ],
            shamus => [
                Mood.angry,
                `from a dramen tree branch, and there's a Dramen tree on Entrana! Now leave me alone yer great elephant!`,
            ],
            ...disappears,
        ],
    };
};

const whereIsZanaris = (goTo: GoTo<Label>): DialogueTree => [
    player => [Mood.neutral, `I want to find Zanaris.`],
    shamus => [
        Mood.neutral,
        `Zanaris is it now? Well well well... Yer'll be needing to be going to that funny little shed out there in the swamp, so you will.`,
    ],
    player => [Mood.confused, `...but... I thought... Zanaris was a city...?`],
    shamus => [Mood.neutral, `Aye that it is!`],
    options => [
        `How does it fit in a shed then?`,
        [
            player => [Mood.confused, `...How does it fit in a shed then?`],
            shamus => [
                Mood.angry,
                `Ah yer stupid elephant! The city isn't IN the shed! The doorway to the shed is being a portal to Zanaris, so it is.`,
            ],
            player => [Mood.confused, `So I just walk into the shed and end up in Zanaris then?`],
            goTo('staff'),
        ],
        `I've been in that shed, I didn't see a city.`,
        [player => [Mood.angry, `I've been in that shed, I didn't see a city.`], goTo('staff')],
    ],
];

export const talkToShamus: npcInteractionActionHandler = async ({ player, npc }) => {
    await converse([player, { npc, key: 'shamus' }], parts(player, npc), 'caught');
};
