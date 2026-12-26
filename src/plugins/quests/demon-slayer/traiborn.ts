import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import { BONES, BONES_NEEDED, Stage, TRAIBORN_KEY, bonesStillNeeded, handOverBones, owns, setStage, stageOf } from './stages';

/**
 * Wizard Traiborn on the first floor of the Wizards' Tower: his key, sealed away by a ritual that wants 25 bones.
 * 2004scape's traiborn.rs2 for the conversation and its moods; the rework's bone hand-over is the OSRS wiki
 * transcript's (all the bones carried in one go, "You give Traiborn X sets of bones", how many more he needs), which
 * capture 1843 shows for a full 25. The spell is that capture's too (t9883-9897): he chants with
 * qip_ds_bones_wizard_anim and the bones' magic on him, his wardrobe of valuable stuff (17434) comes up out of the
 * floor, he opens it, and it sinks again as he hands over the key. 2004scape's
 * boxes about bones in a circle and arms waved went with the rework: capture 1843 has none.
 *
 * The OSRS "Talk about Demon Slayer." menu in front of it all is later (2004scape and 2009scape have the key as one
 * of his three choices) and is left out.
 */
const WARDROBE = 17434;
const SPINACH_ROLL = 'rs:spinach_roll';
/** Set cornerwise (shape 11) in his room's north-west, as recorded; the 435's room has that tile free. */
const WARDROBE_AT = { x: 3111, y: 3163, level: 1, type: 11, orientation: 3 };
const WARDROBE_SINKS = 4600;
const SPELL_ANIMATION = 4602;
/** qip_ds_bone_spotanim, on Traiborn as he chants. */
const BONE_MAGIC = 777;
const OPEN_ANIMATION = 536;
const SOUNDS = {
    spell: 'rs:sound/ds_bone_spell',
    appears: 'rs:sound/ds_cupboard_appear',
    opens: 'rs:sound/chest_open',
    sinks: 'rs:sound/ds_cupboard_dissappear',
};
/** Ticks from the wardrobe's rising: he opens it, it sinks (and he hands over the key), it is gone. */
const OPENS_AT = 2;
const SINKS_AT = 4;
const GONE_AT = 14;

type Label = 'menu' | 'thingummywut' | 'teachMe' | 'keyAsked' | 'lookingAfter' | 'knight' | 'spinach' | 'justTell' | 'keysAround' | 'beOff';

const parts = (player: Player): Parts<Label> => {
    const beOffOrKeys = (goTo: GoTo<Label>): DialogueTree => [
        options => [`Err I'd better be off really.`, [goTo('beOff')], `Well, have you got any keys knocking around?`, [goTo('keysAround')]],
    ];
    const askingForKey = stageOf(player) === Stage.keyHunt;
    return {
        menu: goTo => [
            traiborn => [Mood.confused, `Ello young thingummywut.`],
            options => [
                `What's a thingummywut?`,
                [goTo('thingummywut')],
                `Teach me to be a mighty and powerful wizard.`,
                [goTo('teachMe')],
                ...(askingForKey ? [`I need to get a key given to you by Sir Prysin.`, [goTo('keyAsked')]] : []),
            ],
        ],
        thingummywut: goTo => [
            player => [Mood.shock, `What's a thingummywut?`],
            traiborn => [Mood.shock, `A thingummywut? Where? Where?`],
            traiborn => [Mood.shock, `Those pesky thingummywuts. They get everywhere. They leave a terrible mess too.`],
            options => [
                `Err you just called me a thingummywut.`,
                [
                    player => [Mood.happy, `Err you just called me thingummywut.`],
                    traiborn => [Mood.shock, `You're a thingummywut? I've never seen one up close before. They said I was mad!`],
                    traiborn => [
                        Mood.shock,
                        `Now you are my proof! There ARE thingummywuts in this tower. Now where can I find a cage big enough to keep you?`,
                    ],
                    options => [
                        `Err I'd better be off really.`,
                        [goTo('beOff')],
                        `They're right, you are mad.`,
                        [
                            player => [Mood.happy, `They're right, you are mad.`],
                            traiborn => [Mood.sad, `That's a pity. I thought maybe they were winding me up.`],
                        ],
                    ],
                ],
                `Tell me what they look like and I'll mash 'em.`,
                [
                    player => [Mood.angry, `Tell me what they look like and I'll mash 'em.`],
                    traiborn => [Mood.shock, `Don't be ridiculous. No-one has ever seen one.`],
                    traiborn => [
                        Mood.shock,
                        `They're invisible, or a myth, or a figment of my imagination. Can't remember which right now.`,
                    ],
                ],
            ],
        ],
        teachMe: () => [
            player => [Mood.neutral, `Teach me to be a mighty and powerful wizard.`],
            traiborn => [
                Mood.shock,
                `Wizard eh? You don't want any truck with that sort. They're not to be trusted. That's what I've heard anyways.`,
            ],
            options => [
                `So aren't you a wizard?`,
                [
                    player => [Mood.neutral, `So aren't you a wizard?`],
                    traiborn => [Mood.angry, `How dare you? Of course I'm a wizard. Now don't be so cheeky or I'll turn you into a frog.`],
                ],
                `Oh I'd better stop talking to you then.`,
                [
                    player => [Mood.neutral, `Oh I'd better stop talking to you then.`],
                    traiborn => [Mood.happy, `Cheerio then. It was nice chatting to you.`],
                ],
            ],
        ],
        keyAsked: goTo => [
            player => [Mood.neutral, `I need to get a key given to you by Sir Prysin.`],
            traiborn => [Mood.confused, `Sir Prysin? Who's that? What would I want his key for?`],
            options => [
                `He told me you were looking after it for him.`,
                [goTo('lookingAfter')],
                `He's one of the King's knights.`,
                [goTo('knight')],
                `Well, have you got any keys knocking around?`,
                [goTo('keysAround')],
            ],
        ],
        lookingAfter: goTo => [
            player => [Mood.neutral, `He told me you were looking after it for him.`],
            traiborn => [
                Mood.confused,
                `That wasn't very clever of him. I'd lose my head if it wasn't screwed on. Go and tell him to find someone else to look after his valuables in future.`,
            ],
            options => [
                `Okay, I'll go and tell him that.`,
                [
                    player => [Mood.happy, `Okay, I'll go and tell him that.`],
                    traiborn => [Mood.happy, `Oh that's great, if it wouldn't be too much trouble.`],
                    ...beOffOrKeys(goTo),
                ],
                `Well, have you got any keys knocking around?`,
                [goTo('keysAround')],
            ],
        ],
        knight: goTo => [
            player => [Mood.neutral, `He's one of the King's knights.`],
            traiborn => [Mood.happy, `Say, I remember one of the King's knights. He had nice shoes...`],
            traiborn => [Mood.happy, `...and didn't like my homemade spinach rolls. Would you like a spinach roll?`],
            options => [`Yes please.`, [goTo('spinach')], `Just tell me if you have the key.`, [goTo('justTell')]],
        ],
        spinach: goTo => [
            player => [Mood.happy, `Yes please.`],
            execute(() => giveOrDrop(player, { itemId: gameId(SPINACH_ROLL), amount: 1 })),
            item => [
                SPINACH_ROLL,
                `Traiborn digs around in the pockets of his robes. After a few moments he triumphantly presents you with a spinach roll.`,
            ],
            player => [Mood.happy, `Thank you very much.`],
            ...beOffOrKeys(goTo),
        ],
        justTell: goTo => [
            player => [Mood.neutral, `Just tell me if you have the key.`],
            traiborn => [Mood.confused, `The key? The key to what?`],
            traiborn => [
                Mood.confused,
                `There's more than one key in the world don't you know? Would be a bit odd if there was only the one.`,
            ],
            options => [
                `It's the key to get a sword called Silverlight.`,
                [
                    player => [Mood.neutral, `It's the key to get a sword called Silverlight.`],
                    traiborn => [
                        Mood.confused,
                        `Silverlight? Never heard of that. Sounds a good name for a ship. Are you sure it's not the name of a ship rather than a sword?`,
                    ],
                    options => [
                        `Yeah, pretty sure.`,
                        [
                            player => [Mood.neutral, `Yeah, pretty sure.`],
                            traiborn => [Mood.confused, `That's a pity, waste of a name.`],
                            ...beOffOrKeys(goTo),
                        ],
                        `Well, have you got any keys knocking around?`,
                        [goTo('keysAround')],
                    ],
                ],
                `You've lost it, haven't you?`,
                [
                    player => [Mood.neutral, `You've lost it haven't you?`],
                    traiborn => [Mood.angry, `Me? Lose things? That's a nasty accusation.`],
                    goTo('keysAround'),
                ],
            ],
        ],
        keysAround: () => [
            player => [Mood.neutral, `Well, have you got any keys knocking around?`],
            traiborn => [
                Mood.confused,
                `Now you come to mention it, yes I do have a key. It's in my special closet of valuable stuff. Now how do I get into that?`,
            ],
            traiborn => [
                Mood.confused,
                `I sealed it using one of my magic rituals. So it would make sense that another ritual would open it again.`,
            ],
            player => [Mood.neutral, `So do you know what ritual to use?`],
            traiborn => [Mood.neutral, `Let me think a second.`],
            traiborn => [
                Mood.confused,
                `Yes a simple drazier style ritual should suffice. Hmm, main problem with that is I'll need 25 sets of bones. Now where am I going to get hold of something like that?`,
            ],
            options => [
                `Hmm, that's too bad. I really need that key.`,
                [
                    player => [Mood.sad, `Hmm, that's too bad. I really need that key.`],
                    traiborn => [Mood.neutral, `Ah well, sorry I couldn't be any more help.`],
                ],
                `I'll get the bones for you.`,
                [
                    player => [Mood.neutral, `I'll help get the bones for you.`],
                    traiborn => [Mood.happy, `Ooh that would be very good of you.`],
                    player => [Mood.neutral, `Okay, I'll speak to you when I've got some bones.`],
                    execute(() => {
                        if (stageOf(player) === Stage.keyHunt) {
                            setStage(player, Stage.findBones);
                        }
                    }),
                ],
            ],
        ],
        beOff: () => [
            player => [Mood.neutral, `Err I'd better be off really.`],
            traiborn => [Mood.confused, `Oh ok, have a good time, and watch out for sheep! They're more cunning than they look.`],
        ],
    };
};

/** The bones carried, the plain ones first, up to `most`: how many were taken. */
const takeBones = (player: Player, most: number): number => {
    let taken = 0;
    for (const bones of BONES) {
        taken += takeItems(player, gameId(bones), most - taken);
    }
    return taken;
};

const bonesCarried = (player: Player): number => BONES.reduce((sum, bones) => sum + player.inventory.amount(gameId(bones)), 0);

/** The wardrobe out of the floor, open and sinking again, for the player alone; it goes by itself once it has sunk. */
const ritual = async (player: Player, npc: Npc): Promise<void> => {
    const wardrobe = { objectId: WARDROBE, ...WARDROBE_AT } as LandscapeObject;
    const instance = player.personalInstance;
    instance.spawnGameObject(wardrobe);
    player.playSound(SOUNDS.appears);
    npc.face(new Position(WARDROBE_AT.x, WARDROBE_AT.y, WARDROBE_AT.level));
    await activeWorld.ticks(OPENS_AT);
    npc.playAnimation(OPEN_ANIMATION);
    player.playSound(SOUNDS.opens);
    await activeWorld.ticks(SINKS_AT - OPENS_AT);
    instance.animateGameObject(wardrobe, WARDROBE_SINKS);
    player.playSound(SOUNDS.sinks);
    void activeWorld.ticks(GONE_AT - SINKS_AT).then(() => instance.despawnGameObject(wardrobe));
};

/** How the bone hunt goes: the bones carried handed in, how many more, and the key when they are all in. */
const findingBones = async (player: Player, npc: Npc): Promise<void> => {
    const participants = [player, { npc, key: 'traiborn' }];
    const carried = bonesCarried(player);
    if (carried < 1) {
        await dialogue(participants, [
            traiborn => [Mood.confused, `How are you doing finding bones?`],
            player => [Mood.bored, `I haven't got any at the moment.`],
            traiborn => [Mood.confused, `Never mind. Keep working on it.`],
        ]);
        return;
    }
    const asked = await dialogue(participants, [
        traiborn => [Mood.confused, `How are you doing finding bones?`],
        player => [Mood.happy, `I have some bones.`],
        traiborn => [Mood.confused, `Give 'em here then.`],
    ]);
    // The stage read again: the conversation waited on the player
    const stage = stageOf(player);
    if (!asked || stage === 'complete' || stage < Stage.findBones || stage >= Stage.gotTraibornKey) {
        return;
    }
    const { stage: after } = handOverBones(stage, bonesCarried(player));
    const taken = takeBones(player, after - stage);
    setStage(player, stage + taken);
    const given = `You give Traiborn ${taken} ${taken === 1 ? 'set' : 'sets'} of bones.`;
    if (stage + taken < Stage.gotTraibornKey) {
        await dialogue(participants, [
            text => given,
            player => [Mood.neutral, `That's all of them.`],
            traiborn => [Mood.confused, `I still need ${bonesStillNeeded(stage + taken)} more.`],
            player => [Mood.neutral, `Ok, I'll keep looking.`],
        ]);
        return;
    }
    const handOverKey = evenIfTheyLeave(player, () => giveOrDrop(player, { itemId: gameId(TRAIBORN_KEY), amount: 1 }));
    const chanted = await dialogue(participants, [
        text => given,
        traiborn => [Mood.happy, `Hurrah! That's all ${BONES_NEEDED} sets of bones.`],
        execute(() => {
            npc.playAnimation(SPELL_ANIMATION);
            npc.playGraphics({ id: BONE_MAGIC, height: 0, delay: 0 });
            player.playSound(SOUNDS.spell);
        }),
        traiborn => [
            Mood.confused,
            `Wings of dark and colour too, Spreading in the morning dew; Locked away I have a key; Return it now, please, unto me.`,
        ],
    ]);
    if (chanted) {
        await ritual(player, npc);
        handOverKey();
        await dialogue(participants, [
            item => [TRAIBORN_KEY, `Traiborn hands you a key.`],
            player => [Mood.happy, `Thank you very much.`],
            traiborn => [Mood.happy, `Not a problem for a friend of Sir What's-his-face.`],
        ]);
    }
    // All 25 are in: the key is the player's even if they walked off, or left the world, before he got it out
    handOverKey();
};

export const talkToTraiborn: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage === Stage.gotTraibornKey && !owns(player, TRAIBORN_KEY)) {
        await dialogue(
            [player, { npc, key: 'traiborn' }],
            [
                traiborn => [Mood.confused, `Ello young thingummywut.`],
                player => [Mood.sad, `I've lost the key you gave to me.`],
                traiborn => [
                    Mood.confused,
                    `Yes I know, it was returned to me. If you want it back you're going to have to collect another 25 sets of bones.`,
                ],
                execute(() => setStage(player, Stage.findBones)),
            ],
        );
        return;
    }
    if (stage !== 'complete' && stage >= Stage.findBones && stage < Stage.gotTraibornKey) {
        await findingBones(player, npc);
        return;
    }
    await converse([player, { npc, key: 'traiborn' }], parts(player), 'menu');
};
