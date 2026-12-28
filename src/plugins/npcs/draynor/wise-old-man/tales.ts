import { questProgressOf } from '@engine/action/hook/hook-filters';
import { type DialogueTree, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_ID as HAZEEL_CULT, isForHazeel } from '@plugins/quests/hazeel-cult/stages';
import { Mood } from '@plugins/quests/mesanim';
import { QUEST_ID as TEMPLE_OF_IKOV } from '@plugins/quests/temple-of-ikov/stages';
import { ArenaStage, arenaStageOf } from '@plugins/world/mage-arena/state';
import { hasConfession, hasWatchedTape, heardConfession } from '../bank-robbery/robbery-state';

/**
 * What the Wise Old Man tells of the world: both games' transcripts (Transcript:Wise Old Man), which agree on nearly every line. Where they do not, what two of three
 * have: Old School's, RuneScape's and the server of 2009's. But his Wilderness, his biggest monsters and his talk of random events are Old School's alone, for a
 * reason: the others speak of the Wilderness after its fighting was taken out (December 2007) and of the God Wars (August 2007), and RuneScape took the random events
 * from him on 6 May 2009. What he says to who has done quests that are not built waits here for them.
 *
 * So "a man named Arrav", "strange artifact", "four elements" and "How did it end?" are RuneScape's and 2009's against Old School's; and "RuneScape has three gods" is Old School's
 * line with the world's name of 2006, for its "Gielinor".
 *
 * UNVERIFIED (RT-5): that all of it was so in October 2006, and not only in August 2007; the titles of the menus, which are RuneScape's; which of his
 * hat's three answers is offered when; and the faces, which are ours. A film of 2005 to 2007 of him would settle them.
 */
const has = (player: Player, questId: string): boolean => questProgressOf(player, questId) === 'complete';
const isWoman = (player: Player): boolean => player.appearance.gender === 1;

const TOPIC = 'Pick a topic';
const YES = 'Yes please.';
export const SOME_OTHER_TIME = 'Thanks, maybe some other time.';

export const farewell = ({ displayName }: Player): DialogueTree => [
    player => [Mood.neutral, SOME_OTHER_TIME],
    man => [Mood.neutral, `As you wish. Farewell, ${displayName}.`],
];

const goOn: DialogueTree = [options => [YES, [player => [Mood.happy, YES], leadTo(() => topics)], SOME_OTHER_TIME, [leadTo(farewell)]]];
const askMore: DialogueTree = [man => [Mood.neutral, "Is there anything else you'd like to ask?"], ...goOn];

const wilderness: DialogueTree = [
    player => [Mood.quiz, 'Could you tell me about the Wilderness, please?'],
    man => [Mood.neutral, 'If Entrana is a land dedicated to the glory of Saradomin, the Wilderness is surely the land of Zamorak.'],
    man => [
        Mood.neutral,
        "It's a dangerous place, where adventurers such as yourself may attack each other, using all their combat skills in the struggle for survival.",
    ],
    man => [
        Mood.neutral,
        'The Wilderness has different levels. In a low level area, you can only fight adventurers whose combat level is close to yours.',
    ],
    man => [
        Mood.neutral,
        'But if you venture into the high level areas in the far north, you can be attacked by adventurers who are significantly stronger than you.',
    ],
    man => [Mood.neutral, "Of course, you'd be able to attack considerably weaker people too, so it can be worth the risk."],
    man => [
        Mood.neutral,
        "If you dare to go to the far north-west of the Wilderness, there's a building called the Mage Arena where you can learn to summon the power of Saradomin himself!",
    ],
    ...askMore,
];

const jungles = (player: Player): DialogueTree => [
    player => [Mood.quiz, 'What can you tell me about jungles?'],
    man => [Mood.neutral, "If it's a jungle you want, look no further than the southern regions of Karamja."],
    man => [Mood.neutral, 'Once you get south of Brimhaven, the whole island is pretty much covered in exotic trees, creepers and shrubs.'],
    man => [
        Mood.neutral,
        "There's a small settlement called Tai Bwo Wannai Village in the middle of the island. It's a funny place; the chieftain's an unfriendly chap and his sons are barking mad.",
    ],
    man => [Mood.laugh, 'Honestly, one of them asked me to stuff a dead monkey with seaweed so he could EAT it!'],
    ...(has(player, 'rs:tai_bwo_wannai_trio') ? [player => [Mood.happy, "Yes, I've met them."]] : []),
    man => [
        Mood.neutral,
        "Further south you'll find Shilo Village. It's been under attack by terrifying zombies in recent months, if my sources are correct.",
    ],
    ...(has(player, 'rs:shilo_village')
        ? [player => [Mood.happy, "I've dealt with them, although there are a few still knocking about."]]
        : []),
    man => [
        Mood.neutral,
        "The jungle's filled with nasty creatures. There are vicious spiders that you can hardly see before they try to bite your legs off, and great big jungle ogres.",
    ],
    ...askMore,
];

const underground: DialogueTree = [
    player => [Mood.quiz, "Tell me about what's underground."],
    man => [Mood.quiz, 'Oh, the dwarven realms?'],
    man => [
        Mood.neutral,
        "Yes, there was a time, back in the Fourth Age, when we humans wouldn't have been able to venture underground. That was before we had magic; the dwarves were quite a threat.",
    ],
    man => [
        Mood.neutral,
        "Still, it's much more friendly now. You can visit the vast dwarven mine if you like; the entrance is on the mountain north of Falador.",
    ],
    man => [
        Mood.neutral,
        'If you go further west you may be able to visit the dwarven city of Keldagrim. But they were a bit cautious about letting humans in, last time I asked.',
    ],
    man => [
        Mood.neutral,
        "On the other hand, if you go west of Brimhaven, you'll find a huge underground labyrinth full of giants, demons, dogs and dragons to fight. It's even bigger than the caves under Taverley, although the Taverley dungeon's pretty good for training your combat skills.",
    ],
    ...askMore,
];

const mysticalRealms = (player: Player): DialogueTree => [
    player => [Mood.quiz, 'What mystical realms can I visit?'],
    man =>
        has(player, 'rs:lost_city')
            ? [
                  Mood.neutral,
                  "Well, you've been to Zanaris. I met a fairy years ago who said she lived there. She was an incredible warrior, considering that she wasn't even a metre tall.",
              ]
            : [Mood.neutral, "The fabled Lost City of Zanaris has an entrance somewhere near here. Perhaps some day you'll go there."],
    man => [
        Mood.neutral,
        'Also, in my research I came across ancient references to some kind of Abyss. Demons from the Abyss have already escaped into this land; Saradomin be thanked that they are very rare!',
    ],
    ...(has(player, 'rs:the_golem')
        ? [
              player => [Mood.neutral, "I've been through a portal into the lair of some ancient demon. It was in the city of Uzer."],
              man => [
                  Mood.neutral,
                  'Ah, Uzer. A city much favoured by Saradomin, destroyed by Thammaron, the elder-demon, late in the Third Age.',
              ],
              player => [Mood.neutral, "Yeah, there isn't much left there."],
          ]
        : []),
    ...askMore,
];

const mightyMonsters = (player: Player): DialogueTree => [
    player => [Mood.quiz, "What's the biggest monster in the world?"],
    man => [
        Mood.neutral,
        "There's a mighty fire-breathing dragon living underground in the deep Wilderness, known as the King Black Dragon. It's a fearsome beast, with a breath that can poison you, freeze you to the ground or incinerate you where you stand.",
    ],
    man => [
        Mood.neutral,
        'But even more deadly is the Queen of the Kalphites. As if her giant mandibles of death were not enough, she also throws her spines at her foes with deadly force. She can even cast rudimentary spells.',
    ],
    man => [Mood.neutral, 'Some dark power must be protecting her, for she can block attacks using prayer just as humans do.'],
    man => [
        Mood.neutral,
        "Another beast that's worthy of a special mention is the Shaikahan. It dwells in the eastern reaches of Karamja, and is almost impossible to kill except with specially prepared weapons.",
    ],
    ...(has(player, 'rs:tai_bwo_wannai_trio')
        ? [player => [Mood.happy, "Actually, that one's dead. I've been helping a barmy hunter who'd sworn to kill it."]]
        : []),
    ...askMore,
];

const poison: DialogueTree = [
    player => [Mood.quiz, 'What does poison do?'],
    man => [
        Mood.neutral,
        'Many monsters use poison against their foes. If you get poisoned, you will not feel it at the time, but later you will begin to suffer its effects, and your life will drain slowly from you.',
    ],
    man => [
        Mood.neutral,
        'Over time the effects dwindle to nothing, but if you had already been wounded you might die before they wear off completely.',
    ],
    man => [Mood.neutral, 'Fortunately, followers of Guthix have devised potions that can cure the poison or even give immunity to it.'],
    man => [
        Mood.neutral,
        'Should you wish to use poison against your own enemies and those of our Lord Saradomin, there is a potion that you can smear on your daggers, arrows, spears, javelins and throwing knives.',
    ],
    ...askMore,
];

const goodDrops: DialogueTree = [
    player => [Mood.quiz, 'What monsters drop good items?'],
    man => [
        Mood.neutral,
        'As a general rule, tougher monsters drop more valuable items. But even a lowly hobgoblin can drop valuable gems; it just does this extremely rarely.',
    ],
    man => [
        Mood.neutral,
        'If you can persuade the Slayer Masters to train you as a Slayer, you will be able to fight certain monsters that drop valuable items far more often.',
    ],
    man => [
        Mood.neutral,
        'You might care to invest in an enchanted dragonstone ring. These are said to make a monster drop its most valuable items a little more often.',
    ],
    ...askMore,
];

const randomEvents: DialogueTree = [
    player => [Mood.quiz, "What are these strange monsters that keep appearing out of nowhere and attacking me when I'm training?"],
    man => [Mood.neutral, 'Ah, I imagine you see a lot of those.'],
    man => [
        Mood.neutral,
        "Creatures such as the rock golem, river troll and tree spirit dwell in places where adventurers frequently go to train their skills. While you're training you will often disturb one by accident. It will then get angry and attack you. The safest way to deal with them is to run away immediately, but they sometimes drop valuable items if you kill them.",
    ],
    ...askMore,
];

/** From how many quest points on he calls somebody a noted adventurer. */
const NOTED = 80;
const heroes = (player: Player): DialogueTree => [
    player => [Mood.happy, 'Tell me about valiant heroes!'],
    man => [Mood.laugh, 'Ha ha ha... There are plenty of heroes. Always have been, always will be, until the fall of the world.'],
    man => [
        Mood.neutral,
        player.getQuestPoints() < NOTED
            ? "If you'd do a few more quests, you'd soon become a fairly noted adventurer yourself."
            : "You're quite a noted adventurer yourself!",
    ],
    man => [Mood.neutral, 'But I suppose I could tell you of a couple...'],
    man => [
        Mood.neutral,
        'Yes, there was a man named Arrav. No-one knew where he came from, but he was a fearsome fighter, a skilful hunter and a remarkable farmer. He lived in the ancient settlement of Avarrocka, defending it from goblins, until he went forth in search of some strange artifact long desired by the dreaded Mahjarrat.',
    ],
    man => [Mood.neutral, 'Perhaps some day I shall be able to tell you what became of him.'],
    man => [
        Mood.sad,
        'But do not let your head be turned by heroics. Randas was another great man, but he let himself be beguiled into turning to serve Zamorak, and they say he is now a mindless creature deep in the Underground Pass that leads to Isafdar.',
    ],
    ...askMore,
];

const originOfMagic = (player: Player): DialogueTree => [
    player => [Mood.quiz, 'Where did humans learn to use magic?'],
    man => [Mood.happy, 'Ah, that was quite a discovery! It revolutionised our way of life and jolted us into the Fifth Age of the world.'],
    man => [
        Mood.neutral,
        'They say a traveller in the north discovered the key, although no records state exactly what he found. From this he was able to summon the magic of four elements, using magic as a tool and a weapon. He and his followers learnt how to bind the power into little stones so that others could use it.',
    ],
    man => [
        Mood.neutral,
        'In the land south of here they constructed an immense tower where the power could be studied, but followers of Zamorak destroyed it with fire many years ago, and most of the knowledge was lost.',
    ],
    ...(has(player, 'rs:rune_mysteries')
        ? [
              man => [Mood.happy, "I hear you've been very helpful to the wizards who are working on the mysteries of the rune stones."],
              player => [Mood.neutral, "Well, I didn't do much..."],
          ]
        : [man => [Mood.neutral, 'Perhaps one day those lost secrets will be uncovered once more.']]),
    ...askMore,
];

const settlements = (player: Player): DialogueTree => [
    player => [Mood.quiz, "I suppose you'd know about the history of today's cities?"],
    man => [Mood.neutral, 'Yes, there are fairly good records of the formation of the cities from primitive settlements.'],
    man => [
        Mood.neutral,
        'In the early part of the Fourth Age, of course, there were no permanent settlements. Tribes wandered the lands, staying where they could until the resources were exhausted.',
    ],
    man => [
        Mood.neutral,
        "This changed as people learnt to grow crops and breed animals, and now there are very few of the old nomadic tribes. There's at least one tribe roaming between the Troll Stronghold and Rellekka, though.",
    ],
    ...(has(player, 'rs:mountain_daughter')
        ? [
              player => [Mood.neutral, "Yes, I've met them. They're all mad."],
              man => [Mood.neutral, "Truly, their faith in natural spirits is rather foolish, but they're a pleasant enough people."],
              man => [Mood.neutral, 'Anyway, what was I saying? Ah, yes...'],
          ]
        : []),
    man => [Mood.neutral, 'One settlement was Avarrocka, a popular trading centre.'],
    man => [
        Mood.neutral,
        'In the west, Ardougne gradually formed under the leadership of the Carnillean family, despite the threat of the Mahjarrat warlord Hazeel who dwelt in that area until his downfall.',
    ],
    ...(has(player, HAZEEL_CULT)
        ? isForHazeel(player)
            ? [
                  player => [Mood.angry, "He'll be back, just you wait!"],
                  man => [Mood.sad, "Oh dear, I hope you haven't done anything rash!"],
              ]
            : foiledHazeel
        : []),
    ...askMore,
];
const foiledHazeel: DialogueTree = [
    player => [Mood.happy, "I've foiled a dastardly Zamorakian plot to have Hazeel resurrected."],
    man => [Mood.happy, "So I'd heard. Lord Saradomin is smiling on you."],
];

const himself = (player: Player): DialogueTree => [
    player => [Mood.quiz, 'Tell me about yourself, old man.'],
    man => [Mood.quiz, 'Ah, so you want to know about me, eh?'],
    man => [Mood.neutral, "Mmm... what could I say about myself? Let's see what I've done..."],
    man => [
        Mood.neutral,
        "I've delved into the dungeon west of Brimhaven and heard the terrifying CRASH of the steel dragons battling each other for territory.",
    ],
    man => [Mood.neutral, 'I spent some years on Entrana, where I learnt the techniques of pure meditation.'],
    man => [
        Mood.neutral,
        "I've wandered through the vast desert that lies south of Al Kharid and seen the great walls of Menaphos and Sophanem.",
    ],
    ...(has(player, 'rs:icthlarins_little_helper') ? aboutTheSphinx(player) : []),
    man => [
        Mood.neutral,
        "Apart from all that, I've spent many a happy hour in dusty libraries, searching through ancient scrolls and texts for the wisdom of those who have passed on.",
    ],
    man => [Mood.quiz, "Plus plenty of other adventures, quests, journeys... Is there anything else you'd like to know?"],
    ...goOn,
];
const aboutTheSphinx = (player: Player): DialogueTree => [
    player => [
        Mood.quiz,
        "That feline statue you've got on your bookshelf there - I'm sure I saw something like that when I was in Sophanem.",
    ],
    man => [Mood.shifty, "I've always liked to collect little trinkets to remind me of the time when my life was more - ah - exciting."],
    player => [Mood.quiz, "So you've spoken to the Sphinx, then?"],
    man => [Mood.laugh, `Spoken to a sphinx, you say? My dear young ${isWoman(player) ? 'lady' : 'man'}, you can't possibly be serious!`],
    player => [Mood.confused, 'What do you mean?'],
    man => [
        Mood.laugh,
        "Ha ha ha! The people who live deep in the shifting sands of the desert will often tell travellers tall tales of strange beasts, but that doesn't mean any of it's remotely true!",
    ],
    player => [Mood.confused, "But I've met the Sph..."],
    man => [Mood.angry, 'Please, adventurer, there is nothing to be gained by interfering in matters you do not understand.'],
    man => [Mood.neutral, 'Even if such a creature were to exist...'],
    player => [Mood.neutral, '... which it does...'],
    man => [Mood.angry, 'EVEN IF SUCH A CREATURE WERE TO EXIST it would be terribly dangerous for you to get involved in its business.'],
    man => [
        Mood.neutral,
        'I have heard of terrible things happening to travellers in that land, and I would not wish for you to be dragged into anything like that.',
    ],
    man => [
        Mood.neutral,
        'Indeed, I have heard of adventurers doing the most shameful and blasphemous deeds believing themselves to be acting on behalf of some false god!',
    ],
    player => [Mood.shifty, 'Hmmm?'],
    man => [Mood.neutral, 'So please do not speak to me of this matter again. Now, I believe I was telling you of my adventurous youth...'],
];

const threeGods = (player: Player): DialogueTree => [
    player => [Mood.quiz, 'I heard that RuneScape has three gods.'],
    man => [Mood.neutral, 'Indeed. This is correct: Saradomin, Guthix and Zamorak.'],
    man => [Mood.happy, 'Saradomin, the great and glorious, gives life to this world.'],
    man => [Mood.angry, 'Zamorak craves only death and destruction.'],
    man => [
        Mood.neutral,
        "Guthix, calling itself a god of 'balance', holds no allegiance, but simply aids whatever cause suits its shifting purpose.",
    ],
    ...otherGods(player),
];
/** Those who have met other gods bring them up; one who has been in the pyramid of the desert ends the talk with it. */
const otherGods = (player: Player): DialogueTree => {
    const hasBeenInThePyramid = has(player, 'rs:desert_treasure');
    return [
        ...(has(player, 'rs:digsite_quest') ? zaros : []),
        ...(hasBeenInThePyramid && has(player, 'rs:digsite_quest')
            ? [
                  player => [
                      Mood.quiz,
                      "Does that mean I shouldn't ask you about the ancient magicks I learnt in that pyramid north of Sophanem?",
                  ],
                  man => [Mood.angry, 'ENOUGH! Begone from me, you foul trickster!'],
              ]
            : [
                  ...(has(player, TEMPLE_OF_IKOV) && !hasBeenInThePyramid ? armadyl(player) : []),
                  ...(has(player, 'rs:icthlarins_little_helper') && !hasBeenInThePyramid ? godsOfSophanem : []),
                  ...askMore,
              ]),
    ];
};
const zaros: DialogueTree = [
    player => [Mood.quiz, "So who's Zaros?"],
    man => [Mood.shock, 'What did you say?'],
    player => [Mood.neutral, 'I discovered a buried altar to a god called Zaros.'],
    man => [Mood.angry, 'Please, do not speak further of this. No good can come of meddling in such things.'],
    player => [Mood.quiz, 'So Zaros is real?'],
    man => [Mood.angry, 'Adventurer, my patience is limited. Speak to me no further of this - this - this foolishness.'],
];
const armadyl = (player: Player): DialogueTree => [
    player => [Mood.neutral, "I've heard of another god, called Armadyl."],
    man => [Mood.quiz, 'What is this of which you speak?'],
    player => [Mood.neutral, 'A strange man asked me to go into the Temple of Ikov and steal the Staff of Armadyl.'],
    man => [Mood.quiz, "And what makes you believe in this 'Armadyl'?"],
    player => [
        Mood.neutral,
        "Well, there were servants of Armadyl living down in the depths of the temple. They'd been there for generations, guarding the staff.",
    ],
    man => [Mood.quiz, 'So you trusted the word of these people who had been sitting down a hole all their lives?'],
    player => [Mood.confused, 'Um... Yes, I suppose so.'],
    man => [Mood.neutral, "I wouldn't worry about this sacred 'armadyllo' anymore. Just another foolish myth."],
    ...(helpedLucien(player)
        ? [
              player => [Mood.happy, "It's lucky there's no Armadyl! I've pinched his staff and given it to Lucien."],
              man => [Mood.shock, "YOU'VE DONE WHAT?"],
              man => [Mood.sad, "Adventurer, I beg of you, do not meddle in the gods' affairs. No good can come of it."],
          ]
        : [
              player => [Mood.neutral, 'Oh well, the servants rewarded me very kindly for defeating Lucien for them.'],
              man => [Mood.happy, 'That is an impressive feat, adventurer. Truly you must be beloved in the eyes of Saradomin.'],
          ]),
];
const helpedLucien = (player: Player): boolean => player.getQuest(TEMPLE_OF_IKOV).metadata.forLucien === true;
const godsOfSophanem: DialogueTree = [
    player => [Mood.quiz, 'How about Tumeken, Elindis, Icthlarin and the Devourer?'],
    man => [Mood.quiz, 'What names are these?'],
    player => [
        Mood.neutral,
        "Down in Sophanem, they've got a chief god named Tumeken, plus a fertility goddess named Elindis. Icthlarin is their god of the dead and the Devourer...",
    ],
    man => [Mood.angry, 'Adventurer, what folly leads you to think any of these - things, exist?'],
    player => [Mood.neutral, "But I've met Icthlarin! He'd got a jackal's head!"],
    man => [
        Mood.quiz,
        "It is hot in that land, and the heat can affect a traveller in strange ways. Tell me, when you met 'Icthlarin', had you been feeling at all unwell?",
    ],
    player => [Mood.neutral, "Well, now you mention it, I'd just been hypnotised by a weird woman I met in the desert."],
    man => [
        Mood.quiz,
        'So a strange woman interfered with your mind, then you met a man with the head of a jackal, and you decided he must be a god?',
    ],
    player => [Mood.confused, 'Umm...'],
    man => [
        Mood.neutral,
        "Well, make sure you don't get hypnotised again, and I'm sure you'll not meet any more jackal-headed men claiming to be gods!",
    ],
    player => [Mood.confused, 'But...?'],
    man => [Mood.neutral, "It'd probably be best if you don't go there again."],
    player => [Mood.quiz, "But you've been all around that area, haven't you? When you were travelling?"],
    man => [Mood.neutral, 'Indeed, I have.'],
    player => [Mood.quiz, "So you'd know all about their gods?"],
    man => [Mood.shifty, 'I know what I know.'],
    man => [Mood.neutral, 'And knowing what I know, I do not speak of this matter. Perhaps you would be wise to heed my example.'],
];

const warsOfTheGods = (player: Player): DialogueTree => [
    player => [Mood.happy, 'I wanna know about the wars of the gods!'],
    man => [
        Mood.sad,
        'Ah, that was a terrible time. The armies of Saradomin fought gloriously against the minions of Zamorak, but many brave warriors and noble cities were overthrown and destroyed utterly.',
    ],
    ...(has(player, 'rs:shadow_of_the_storm')
        ? [
              man => [
                  Mood.neutral,
                  'You have visited Uzer, and seen for yourself the damage that could be wrought by an elder-demon in its wrath.',
              ],
          ]
        : []),
    player => [Mood.quiz, 'How did it end?'],
    man => [
        Mood.neutral,
        'Before the Zamorakian forces could be utterly routed, Lord Saradomin took pity on them and the battle-scarred world, and allowed a truce.',
    ],
    ...askMore,
];

const mahjarrat = (player: Player): DialogueTree => [
    player => [Mood.quiz, 'What are the Mahjarrat?'],
    man => [
        Mood.neutral,
        'Very little is written about the tribe of the Mahjarrat. They are believed to be from a realm of Freneskae, or Frenaskrae - the spelling in this tongue is only approximate.',
    ],
    man => [Mood.angry, 'One of them, the foul Zamorak, has achieved godhood, although none know how this came about.'],
    man => [
        Mood.neutral,
        'Other Mahjarrat who have been particularly active upon this plane are Hazeel, Lucien, Azzanadra and Zemouregal.',
    ],
    ...(has(player, HAZEEL_CULT)
        ? isForHazeel(player)
            ? [
                  player => [Mood.angry, "Hazeel will rise again, you'll see!"],
                  man => [Mood.sad, 'Adventurer, your actions fill me with concern!'],
              ]
            : foiledHazeel
        : []),
    ...(has(player, TEMPLE_OF_IKOV)
        ? helpedLucien(player)
            ? [
                  player => [Mood.happy, "I've met Lucien. He paid me very nicely for bringing him a staff he wanted."],
                  man => [
                      Mood.sad,
                      'Traveller, I beg of you, do not have further dealings with such creatures! You do not know their power as I do.',
                  ],
              ]
            : [
                  player => [Mood.happy, "I've defeated Lucien."],
                  man => [Mood.neutral, 'Truly, your bravery exceeds your stature. But I fear his defeat will not be permanent.'],
              ]
        : []),
    ...(has(player, 'rs:desert_treasure')
        ? [
              player => [
                  Mood.neutral,
                  'Azzanadra taught me some ancient magical powers after I unlocked the pyramid where he had been trapped.',
              ],
              man => [Mood.scared, 'Leave me, traveller; I am old, and your words fill me with horror.'],
          ]
        : askMore),
];

const powerOfTheGods = (player: Player): DialogueTree => [
    player => [Mood.quiz, 'Can I wield the power of Saradomin myself?'],
    man => [
        Mood.neutral,
        arenaStageOf(player) >= ArenaStage.Complete
            ? 'I see you are already learning to summon the power of Saradomin.'
            : 'If you travel to the Mage Arena in the north-west reaches of the Wilderness, the battle mage Kolodion may be willing to let you learn to summon the power of Saradomin, should you be able to pass his test.',
    ],
    ...askMore,
];

const LIKE_THAT = 'How can I get a hat like that?';
const STOLE_IT = 'You stole it off that woman in the bank!';
const GIVE_IT_BACK = 'You should give it back, you know.';
const offTheirChest: DialogueTree = [
    man => [Mood.quiz, "Now you've got that off your chest, would you like to ask me about anything else?"],
    options => [
        LIKE_THAT,
        [leadTo(() => likeThat)],
        YES,
        [player => [Mood.happy, YES], leadTo(() => topics)],
        SOME_OTHER_TIME,
        [leadTo(farewell)],
    ],
];
const likeThat: DialogueTree = [
    player => [Mood.quiz, LIKE_THAT],
    man => [Mood.neutral, "You could buy one off another player, or wait until they're next made available by the Council."],
    player => [Mood.quiz, 'Can I buy your hat?'],
    man => [Mood.laugh, "Ohhh no, I don't intend to part with this. Would you like to ask me about something else?"],
    ...goOn,
];
const suspectsHim = (player: Player): DialogueTree => [
    player => [Mood.angry, 'Did you steal it from the bank?'],
    man => [Mood.shock, 'Me? Steal from the bank? Whatever do you mean?'],
    player => [Mood.angry, "There's been a break-in at Draynor Bank, and I bet you did it."],
    man => [Mood.shock, 'Oh my goodness, what in the world could make you think I did such a thing?'],
    player => [
        Mood.angry,
        "Well, you've been sitting here looking at the bank ever since you moved into this house. Now someone's robbed the bank, and suddenly your house is full of expensive stuff!",
    ],
    man => [Mood.sad, 'Oh dear, oh dear...'],
    man => [
        Mood.quiz,
        'So what do you think I did? March across the street, smash the bank wall, knock out the bankers and steal all the money?',
    ],
    man => [Mood.sad, "I'm an old man! I walk with a stick! How could I possibly have done that?"],
    player => [Mood.quiz, "So you didn't rob the bank?"],
    man => [
        Mood.neutral,
        `Just run along now, be a good ${isWoman(player) ? 'lass' : 'lad'}, and don't worry yourself about me or my finances!`,
    ],
    player => [Mood.shifty, "Hmmm... But I'll be keeping an eye on you."],
    ...offTheirChest,
];
const accusesHim = (player: Player): DialogueTree => [
    player => [Mood.angry, 'You stole it off that woman in the bank! You stole all this valuable stuff too!'],
    man => [Mood.shock, 'Stole it? How could you possibly think I did such a thing?'],
    player => [Mood.angry, 'I saw you robbing the bank! You killed all those people!'],
    man => [Mood.sad, `Deary me, ${player.displayName}, your imagination is running wild! What could make you think you saw me do that?`],
    player => [Mood.angry, "I've seen a security recording that shows you robbing the bank. The bank's guard showed it to me."],
    man => [Mood.shifty, "You've seen the bank's security recording?"],
    man => [Mood.sad, "Tut tut tut... Oh well, at least you'll never be able to tell the bank about me. They'll never listen."],
    player => [Mood.quiz, "So you're just going to get away with it?"],
    man => [Mood.happy, "That's my plan, yes."],
    execute(() => heardConfession(player)),
    player => [Mood.sad, "But that's... well, it's WRONG!"],
    man => [Mood.angry, "Wrong? WRONG? I'll tell you what's wrong!"],
    man => [
        Mood.angry,
        "I've spent my whole life travelling the world, doing quests for people, saving lives, saving villages from terrifying monsters and all that sort of thing.",
    ],
    man => [
        Mood.angry,
        "Now I'm old, and where do I have to live? In this freezing old house next to a pig-sty, with a bunch of yobs outside who can't keep their hands off the market stalls! What sort of reward is that?",
    ],
    man => [Mood.angry, "So don't talk to me about right and wrong!"],
    player => [Mood.angry, 'Maybe someone SHOULD talk to you about right and wrong...'],
    man => [Mood.angry, 'Bah!'],
    player => [Mood.angry, 'Hmmph!'],
    ...offTheirChest,
];
const giveItBack: DialogueTree = [
    player => [Mood.neutral, GIVE_IT_BACK],
    man => [Mood.neutral, "No, I think I'll keep it."],
    player => [Mood.sad, 'But...'],
    ...offTheirChest,
];
const hisHat = (player: Player): DialogueTree => [
    player => [Mood.quiz, 'I want to ask you about your hat.'],
    man => [Mood.happy, 'Why, thank you! I rather like it myself.'],
    ...(hasWatchedTape(player)
        ? [options => [...(hasConfession(player) ? [GIVE_IT_BACK, giveItBack] : [STOLE_IT, accusesHim(player)]), LIKE_THAT, likeThat]]
        : suspectsHim(player)),
];

const topics: DialogueTree = [
    options =>
        titled(TOPIC, [
            'Distant lands',
            [
                options =>
                    titled(TOPIC, [
                        'The Wilderness',
                        wilderness,
                        'Misty jungles',
                        [leadTo(jungles)],
                        'Underground domains',
                        underground,
                        'Mystical realms',
                        [leadTo(mysticalRealms)],
                    ]),
            ],
            'Strange beasts',
            [
                options =>
                    titled(TOPIC, [
                        'Biggest & Baddest',
                        [leadTo(mightyMonsters)],
                        'Poison and how to survive it',
                        poison,
                        'Wealth through slaughter',
                        goodDrops,
                        'Random events',
                        randomEvents,
                    ]),
            ],
            'Days gone by',
            [
                options =>
                    titled(TOPIC, [
                        'Heroic figures',
                        [leadTo(heroes)],
                        'The origin of magic',
                        [leadTo(originOfMagic)],
                        'Settlements',
                        [leadTo(settlements)],
                        'The Wise Old Man of Draynor Village',
                        [leadTo(himself)],
                    ]),
            ],
            'Gods and demons',
            [
                options =>
                    titled(TOPIC, [
                        'Three gods?',
                        [leadTo(threeGods)],
                        'The wars of the gods',
                        [leadTo(warsOfTheGods)],
                        'The Mahjarrat',
                        [leadTo(mahjarrat)],
                        'Wielding the power of the gods',
                        [leadTo(powerOfTheGods)],
                    ]),
            ],
            'Something to do with you...',
            [leadTo(hisHat)],
        ]),
];

const ASKS = "I'd just like to ask you something.";
/** The choice and all it leads to, for his menu. */
export const asksSomething: [string, DialogueTree] = [
    ASKS,
    [player => [Mood.neutral, ASKS], man => [Mood.happy, 'Please do!'], leadTo(() => topics)],
];
