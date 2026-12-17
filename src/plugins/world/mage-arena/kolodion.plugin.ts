import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { FORMS, followDuels, formBeaten, formStageOf, onDuelWon, startDuel } from './kolodion';
import { ArenaStage, GOD_SPELLS, type GodSpell, arenaStageOf, inMageArena, mageArenaOf, setArenaStage } from './state';

/**
 * Kolodion in the cave, with 2004scape's lines (`kolodion.rs2`): the start of the duel, the return to it, and what
 * he says once it is won. The level-60 refusal is 2004scape's, from a 2005 guide. The line about armour and weapons
 * belongs to RuneScape Classic's barrier and is left out, as the live OSRS recording leaves it.
 */
const KOLODION = 'rs:kolodion';
const MAGIC_TO_ENTER = 60;
// The casts of a god spell in the arena that free it for use anywhere (step 4 counts them)
export const CASTS_TO_LEARN = 100;

const SPELL_WORD: Record<GodSpell, string> = {
    'rs:saradomin_strike': 'strike',
    'rs:claws_of_guthix': 'claw',
    'rs:flames_of_zamorak': 'flame',
};

type Outcome = 'none' | 'fight';

const yesIndeedy = (fight: () => void) => [
    player => [Emote.HAPPY, 'Yes indeedy.'],
    kolodion => [Emote.HAPPY, 'Good, good, you have a healthy sense of competition.'],
    kolodion => [
        Emote.GENERIC,
        'Remember traveller, in my arena hand to hand combat is useless. Your strength will diminish as you enter the arena, but the spells you can learn are amongst the most powerful in RuneScape.',
    ],
    kolodion => [Emote.GENERIC, 'Before I can accept you in, we must duel.'],
    options => ["Ok, let's fight.", letsFight(fight), 'No thanks.', [execute(() => undefined)]],
];

const letsFight = (fight: () => void) => [
    player => [Emote.HAPPY, "Okay, let's fight."],
    kolodion => [Emote.GENERIC, 'I must first check that you are up to scratch.'],
    player => [Emote.HAPPY, "You don't need to worry about that."],
    kolodion => [
        Emote.GENERIC,
        'Not just any magician can enter, only the most powerful, the most feared. Before you can use the power of this arena, you must prove yourself against me.',
    ],
    execute(fight),
];

const noIDont = [player => [Emote.ANGRY, "No I don't."], kolodion => [Emote.GENERIC, 'Your loss.']];

const canIFightHere = (fight: () => void) => [
    player => [Emote.WONDERING, 'Can I fight here?'],
    kolodion => [
        Emote.GENERIC,
        'My arena is open to any high level wizard, but this is no game. Many wizards fall in this arena, never to rise again. The strongest mages have been destroyed.',
    ],
    kolodion => [Emote.WONDERING, "If you're sure you want in?"],
    options => ['Yes indeedy.', yesIndeedy(fight), "No I don't.", noIDont],
];

const barbaric = (fight: () => void) => [
    player => [Emote.SHOCKED, "That's barbaric!"],
    kolodion => [Emote.HAPPY, "Nope, it's magic. But I know what you mean. So do you want to join us?"],
    options => ['Yes indeedy.', yesIndeedy(fight), "No I don't.", noIDont],
];

const whatsThePoint = (fight: () => void) => [
    player => [Emote.WONDERING, "What's the point of that?"],
    kolodion => [
        Emote.GENERIC,
        'We learn how to use our magic to its fullest and how to channel the forces of the cosmos into our world...',
    ],
    kolodion => [Emote.HAPPY, 'But mainly, I just like blasting people into dust.'],
    options => ['Can I fight here?', canIFightHere(fight), "That's barbaric!", barbaric(fight)],
];

const whatNow = [
    player => [Emote.WONDERING, 'What now?'],
    kolodion => [
        Emote.GENERIC,
        'Step into the magic pool. It will take you to a chamber. There, you must decide which god you will represent in the arena.',
    ],
    player => [Emote.HAPPY, 'Thanks, Kolodion.'],
    kolodion => [Emote.HAPPY, "That's what I'm here for."],
];

const howAmIDoing = (player: Player) => {
    const casts = mageArenaOf(player).casts;
    return GOD_SPELLS.map(spell =>
        (casts[spell] ?? 0) >= CASTS_TO_LEARN
            ? ((kolodion => [Emote.HAPPY, `You're experienced enough to use the ${SPELL_WORD[spell]} spell anywhere.`]) as Function)
            : ((kolodion => [
                  Emote.GENERIC,
                  `You still need to train with the ${SPELL_WORD[spell]} spell inside the arena before you can use it outside.`,
              ]) as Function),
    );
};

const talkTo: npcInteractionActionHandler = async ({ player, npc }) => {
    let outcome = 'none' as Outcome;
    const fight = () => {
        outcome = 'fight';
    };
    const stage = arenaStageOf(player);
    const participants = [player, { npc, key: 'kolodion' }];

    if (stage === ArenaStage.NotStarted) {
        if (player.skills.magic.levelForExp < MAGIC_TO_ENTER) {
            await dialogue(participants, [
                player => [Emote.GENERIC, 'Hello there. What is this place?'],
                kolodion => [
                    Emote.ANGRY,
                    'Do not waste my time with trivial questions. I am the Great Kolodion, master of battle magic. I have an arena to run.',
                ],
                player => [Emote.WONDERING, 'Can I enter?'],
                kolodion => [Emote.ANGRY, "Hah! A wizard of your level? Don't be absurd."],
            ]);
            return;
        }
        await dialogue(participants, [
            player => [Emote.GENERIC, 'Hello there. What is this place?'],
            kolodion => [
                Emote.GENERIC,
                'I am the great Kolodion, master of battle magic, and this is my battle arena. Top wizards travel from all over RuneScape to fight here.',
            ],
            options => [
                'Can I fight here?',
                canIFightHere(fight),
                "What's the point of that?",
                whatsThePoint(fight),
                "That's barbaric!",
                barbaric(fight),
            ],
        ]);
    } else if (stage === ArenaStage.Started) {
        await dialogue(participants, letsFight(fight));
    } else if (stage < ArenaStage.Complete) {
        await dialogue(participants, [
            player => [Emote.HAPPY, 'Hi.'],
            kolodion => [Emote.GENERIC, 'You return, young conjurer. You obviously have a taste for the dark side of magic.'],
            execute(fight),
        ]);
    } else if (stage === ArenaStage.Complete) {
        await dialogue(participants, [
            player => [Emote.GENERIC, 'Hello, Kolodion.'],
            kolodion => [Emote.GENERIC, "Hello, young mage. You're a tough one."],
            ...whatNow,
        ]);
    } else {
        await dialogue(participants, [
            player => [Emote.GENERIC, 'Hello, Kolodion.'],
            kolodion => [Emote.GENERIC, 'Hey there, how are you? Are you enjoying the bloodshed?'],
            player => [Emote.GENERIC, "It's not bad; I've seen worse."],
            options => [
                "I think I've had enough for now.",
                [
                    player => [Emote.DROWZY, "I think I've had enough for now."],
                    kolodion => [Emote.GENERIC, "A shame. You're a good battle mage. I hope to see you soon."],
                ],
                'How can I use my new spells outside of the arena?',
                [
                    player => [Emote.WONDERING, 'How can I use my new spells outside of the arena?'],
                    kolodion => [
                        Emote.GENERIC,
                        "Experience, my friend, experience. Once you've used the spell enough times in the arena, you'll be able to use them in the rest of RuneScape.",
                    ],
                    player => [Emote.HAPPY, 'Good stuff.'],
                    kolodion => [Emote.HAPPY, "Not so good for the citizens; they won't stand a chance."],
                    player => [Emote.WONDERING, 'How am I doing so far?'],
                    ...howAmIDoing(player),
                ],
            ],
        ]);
    }

    if (outcome === 'fight') {
        if (arenaStageOf(player) === ArenaStage.NotStarted) {
            setArenaStage(player, ArenaStage.Started);
        }
        await startDuel(player, npc);
    }
};

/**
 * Back in the cave from the duel won, Kolodion congratulates the player and tells them what comes next.
 */
onDuelWon(async player => {
    const kolodion = nearestKolodion(player);
    if (!kolodion) {
        return;
    }
    await dialogue(
        [player, { npc: kolodion, key: 'kolodion' }],
        [kolodion => [Emote.HAPPY, 'Well done, young adventurer; you truly are a worthy battle mage.'], ...whatNow],
    );
});

const nearestKolodion = (player: Player): Npc | undefined =>
    activeWorld.npcList.find(
        npc =>
            npc?.key === KOLODION &&
            npc.visibleTo(player) &&
            npc.position.level === player.position.level &&
            npc.position.distanceBetween(player.position) <= 6,
    );

const ARTICLE: Record<string, string> = {
    human: 'a human',
    ogre: 'an ogre',
    arachnid: 'an arachnid',
    ethereal: 'an ethereal',
    demon: 'a demon',
};

/**
 * 2004scape's rules on attacking in the arena (`npc_combat.rs2`, `pvp_combat.rs2`): only magic there, unless the
 * staff is set to cast; and each player fights Kolodion only in the form their own duel has reached.
 */
setAttackRule('mage-arena', (player, target, means) => {
    const stage = isNpc(target) ? formStageOf(target) : undefined;
    if (stage !== undefined) {
        const own = arenaStageOf(player);
        if (own >= ArenaStage.Complete) {
            return 'You have already proven yourself against Kolodion.';
        }
        if (stage !== Math.max(own, ArenaStage.Started)) {
            if (stage < own) {
                player.sendMessage(`You have already killed Kolodion in his ${FORMS[own - 1]?.name} form.`);
            }
            const name = FORMS[Math.max(own, ArenaStage.Started)].name;
            return stage === ArenaStage.Arachnid || stage === ArenaStage.Demon
                ? `You must now defeat him as ${ARTICLE[name]}.`
                : `You must currently fight Kolodion in his ${name} form.`;
        }
    }
    if (means !== 'magic' && inMageArena(player.position)) {
        return 'Kolodion allows only magical combat within the arena.';
    }
    return undefined;
});

/**
 * A form beaten by a player whose duel has reached it turns into the next; beaten by anyone else, it simply dies,
 * as 2004scape's forms do without a hero.
 */
const defeated: npcDefeatActionHandler = ({ npc, killer, spare }) => {
    const stage = formStageOf(npc);
    if (stage === undefined || !killer || !isPlayer(killer) || arenaStageOf(killer) !== stage) {
        return;
    }
    spare();
    void formBeaten(npc, killer);
};

const onLogin: playerInitActionHandler = () => followDuels(activeWorld);

const plugin: ContentPlugin = {
    pluginId: 'rs:kolodion',
    hooks: [
        { type: 'npc_interaction', npcs: KOLODION, options: 'talk-to', walkTo: true, handler: talkTo },
        { type: 'npc_defeat', npcs: Object.values(FORMS).map(form => form.key), handler: defeated },
        { type: 'player_init', handler: onLogin },
    ],
};

export default plugin;
