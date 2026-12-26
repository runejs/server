import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { QUEST_ID, Stage, ZEALOTS_KEY, isDone, stageOf, stateOf, update } from './stages';

/**
 * The zealot of Saradomin by the mines of Mort Ridge: zealot.rs2, line for line, its moods those of recording 1768. The answers
 * lead to each other from all over, so each is a tree of its own.
 *
 * Lost City asks whether he has spoken of his key before it asks how far the player has come, so that whoever carries the key never hears him
 * on Dayth or the dark: Old School's transcript has those talks, and nobody gets so far without the key. So how far comes first here.
 */

/** human_pickpocket. */
const PICKS_POCKET = 881;
const PICK_SOUND = 'rs:sound/pick';

const HISTORY_AGAIN = 'Can you explain the history of these mines again?';

const stateThyAllegiance: DialogueTree = [
    zealot => [Mood.angry, `State thy allegiance stranger.`],
    options => [
        `I follow the path of Saradomin.`,
        [leadTo(servesSaradomin)],
        `I serve only Zamorak.`,
        [leadTo(servesZamorak)],
        `My beliefs are in accord with the teachings of Guthix.`,
        [leadTo(followsGuthix)],
        `I have no particular allegiance.`,
        [leadTo(noAllegiance)],
    ],
];

const helloAgain: DialogueTree = [zealot => [Mood.quiz, `Hello again. I'm afraid I'm rather preoccupied. What was it you wanted?`]];

/** Before a way in is found: he has spoken of his key, or not yet. */
const askedAgain = (player: Player): DialogueTree => [
    ...helloAgain,
    options =>
        stateOf(player).heardOfKey
            ? [
                  HISTORY_AGAIN,
                  [leadTo(historyAgain)],
                  `Where is the second entrance to the mines?`,
                  [leadTo(whereIsTheEntrance)],
                  `Can I borrow your key?`,
                  [leadTo(borrowTheKey)],
                  `How does a lost artefact that was only legendary help?`,
                  [leadTo(onlyLegendary)],
                  `Why was everyone in the mines slaughtered?`,
                  [leadTo(whySlaughtered)],
              ]
            : [
                  HISTORY_AGAIN,
                  [leadTo(historyAgain)],
                  `Is there any other way into the mines?`,
                  [leadTo(anotherWay)],
                  `How does a lost artefact that was only legendary help?`,
                  [leadTo(onlyLegendary)],
                  `Why was everyone in the mines slaughtered?`,
                  [leadTo(whySlaughtered)],
              ],
];

const hasNews = (news: string, answer: (player: Player) => DialogueTree): DialogueTree => [
    ...helloAgain,
    options => [HISTORY_AGAIN, [leadTo(historyAgain)], news, [leadTo(answer)]],
];

const FOUND_ENTRANCE = "I've found the second entrance to the mine.";

const opening = (player: Player): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.notStarted:
            return stateThyAllegiance;
        case Stage.started:
            return askedAgain(player);
        case Stage.foundLift:
            return hasNews(FOUND_ENTRANCE, foundEntranceAndLift);
        case Stage.foundDarkness:
            return hasNews("I've made it in to the mines.", tooDark);
        case Stage.metDayth:
            return [...helloAgain, leadTo(metAGhost)];
        case Stage.beatDayth:
        case Stage.foundCrystals:
            return [...helloAgain, leadTo(beatTheGhost)];
        default:
            return hasNews(FOUND_ENTRANCE, foundEntrance);
    }
};

const afterwards: DialogueTree = [
    options => [
        `I've done it, I've managed to recreate the salve amulet!`,
        [leadTo(madeTheAmulet)],
        `What powers does the salve amulet have?`,
        [leadTo(whatPowers)],
    ],
];

/** Who has given him his key back. */
const hadItBack: DialogueTree = [
    zealot => [
        Mood.angry,
        `Then it is fortunate for us that Saradomin has guided you. Success certainly doesn't seem likely to have stemmed from rational behaviour on your part.`,
    ],
    player => [Mood.neutral, `You still haven't forgiven me for borrowing your key have you?`],
    zealot => [Mood.angry, `Borrowed!? You stole it!`],
    player => [Mood.confused, `Er, maybe I'd better be going now.`],
];

const hasHisDoubts: DialogueTree = [
    zealot => [
        Mood.confused,
        `That hardly seems likely. There is no way you could have made it to the bottom of the mines without the key which is in my possession.`,
    ],
    options => [
        `I found another way down.`,
        [leadTo(anotherWayDown)],
        `Correction, the key that was in your possession.`,
        [leadTo(wasInYourPossession)],
        `Fine, don't believe me.`,
        [leadTo(dontBelieveMe)],
    ],
];

const hasLostIt: DialogueTree = [
    player => [Mood.neutral, `I seem to have misplaced it, sorry.`],
    zealot => [Mood.angry, `Arrrrrrrgh, you're unbelievable. Get out of my sight.`],
];

const canReturnIt: DialogueTree = [
    options => [
        `Actually, maybe I'll just keep hold of it for now.`,
        [leadTo(keepsTheKey)],
        `Ok, I've finished with it now anyway.`,
        [leadTo(returnsTheKey)],
    ],
];

/** What the stranger serves, and how it leads to what he is about. */
const servesSaradomin = (): DialogueTree => [
    player => [Mood.happy, `I follow the path of Saradomin. Strength through wisdom.`],
    zealot => [Mood.happy, `Ah, a wise choice my friend. But if you truly follow Saradomin, what brings you to these evil lands?`],
    options => [
        `I come seeking challenges and quests.`,
        [leadTo(seeksQuests)],
        `Ok I lied.`,
        [leadTo(lied)],
        `I could ask the same of you.`,
        [leadTo(couldAskTheSame)],
    ],
];

const seeksQuests = (): DialogueTree => [
    player => [Mood.neutral, `I come seeking challenges and quests.`],
    zealot => [
        Mood.happy,
        `A noble cause indeed. One that I can sympathise with, for I myself am upon a quest.  One that will allow Saradomin to be glorified even in these dark lands.`,
    ],
    leadTo(hisQuest),
];

const lied = (): DialogueTree => [
    player => [Mood.neutral, `Ok I lied, I don't support Saradomin. I'm only here for dastardly evil purposes.`],
    zealot => [Mood.angry, `Then leave me, I have no time to listen to your poisonous tongue.`],
];

const couldAskTheSame = (): DialogueTree => [
    player => [Mood.quiz, `I could ask the same of you.`],
    zealot => [
        Mood.neutral,
        `Saradomin has granted you wisdom. The evil creatures of this land are cunning and you are right to question anyone's purpose here.`,
    ],
    zealot => [Mood.neutral, `I am upon a quest. One that will allow Saradomin to be glorified even in these dark lands.`],
    leadTo(hisQuest),
];

const servesZamorak = (): DialogueTree => [
    player => [Mood.angry, `I serve only Zamorak. Strength through chaos.`],
    zealot => [
        Mood.angry,
        `Then begone.  Normally I would strike you down in an instant, but for now I have no time. I am on a quest of the utmost importance.`,
    ],
    options => [
        `What is this quest of which you speak?`,
        [leadTo(asksOfHisQuest)],
        `Fine, I didn't want to talk to you either.`,
        [leadTo(didNotWantToTalk)],
    ],
];

const asksOfHisQuest = (): DialogueTree => [
    player => [Mood.neutral, `What is this quest of which you speak?`],
    zealot => [
        Mood.quiz,
        `It is no concern of yours, but rest assured it will help in crushing you and those others who serve your vile master.`,
    ],
    player => [Mood.laugh, `I doubt that.`],
    zealot => [Mood.angry, `I would expect nothing less of you, misguided as you already are.`],
];

const didNotWantToTalk = (): DialogueTree => [
    player => [Mood.angry, `Fine, I didn't want to talk to you either.`],
    zealot => [Mood.angry, `Fear not fiend, even though I may leave you be, you shall not escape justice at the hands of the righteous.`],
];

const followsGuthix = (): DialogueTree => [
    player => [Mood.neutral, `My beliefs are in accord with the teachings of Guthix. Balance is power.`],
    zealot => [Mood.neutral, `A wishy washy set of beliefs. You should follow Saradomin and find a real purpose in your life.`],
    options => [`And what sort of purpose would that be?`, [leadTo(whatPurpose)], `I can make my own choices.`, [leadTo(ownChoices)]],
];

const whatPurpose = (): DialogueTree => [
    player => [Mood.neutral, `And what sort of purpose would that be?`],
    zealot => [Mood.happy, `To further the glory of Saradomin of course.`],
    zealot => [Mood.neutral, `Take myself, I am upon a quest that will allow Saradomin to be glorified even in these dark lands.`],
    leadTo(hisQuest),
];

const ownChoices = (): DialogueTree => [
    player => [Mood.angry, `I can make my own choices, who are you to dispute them?`],
    zealot => [Mood.neutral, `I look only to help those who are misguided.`],
];

const noAllegiance = (): DialogueTree => [
    player => [Mood.neutral, `I have no particular allegiance.`],
    zealot => [
        Mood.neutral,
        `Then your life is without reason or direction. I would talk to you further on the matter, but for now my attentions must be elsewhere.`,
    ],
    options => [`Then I shall leave you to your business.`, [leadTo(leaveYouToIt)], `Why, what are you doing?`, [leadTo(whatAreYouDoing)]],
];

const whatAreYouDoing = (): DialogueTree => [
    player => [Mood.neutral, `Why, what are you doing?`],
    zealot => [Mood.neutral, `I am upon a quest. One that will allow Saradomin to be glorified even in these dark lands.`],
    leadTo(hisQuest),
];

const leaveYouToIt = (): DialogueTree => [
    player => [Mood.neutral, `Then I shall leave you to your business.`],
    zealot => [Mood.neutral, `I shall pray that Saradomin grants you the wisdom to see through your folly.`],
];

const hisQuest = (): DialogueTree => [
    options => [`What quest is that then?`, [leadTo(whatQuest)], `I hope it goes well.  Goodbye.`, [leadTo(hopeItGoesWell)]],
];

const whatQuest = (): DialogueTree => [player => [Mood.quiz, `What quest is that then?`], leadTo(theHistory)];

const hopeItGoesWell = (): DialogueTree => [
    player => [Mood.neutral, `I hope it goes well.  Goodbye.`],
    zealot => [Mood.happy, `Goodbye, and may Saradomin give you strength through wisdom.`],
];

const historyAgain = (): DialogueTree => [player => [Mood.quiz, `Can you explain the history of these mines again?`], leadTo(theHistory)];

const theHistory = (player: Player): DialogueTree => [
    zealot => [
        Mood.shifty,
        `Well, below the very ground you stand upon lies an intricate network of tunnels that make up the abandoned Mort Ridge mines. These mines used to be a valuable resource to the inhabitants of Morytania.`,
    ],
    zealot => [
        Mood.neutral,
        `As with many things, this changed when Misthalin was finally able to push the minions of Morytania back, and Saradomin himself blessed the river Salve.`,
    ],
    zealot => [
        Mood.neutral,
        `The mines are also the site where the legendary artefact, the salve amulet, was thought to have been carved from the crystals that grow in the lower levels of the mine.`,
    ],
    zealot => [
        Mood.happy,
        `These crystals are thought to be formed by the blessed water of the river Salve as it percolates through the rocks to the lower levels of the mine.`,
    ],
    zealot => [
        Mood.neutral,
        `It is not known what happened to the salve amulet, but it is generally believed that by encapsulating within it some of the goodness of Saradomin himself, it afforded the bearer power over evil.`,
    ],
    zealot => [Mood.neutral, `Saradomin has entrusted me alone with the task of regaining access to the mines, whatever the dangers.`],
    player => [Mood.quiz, `How can an abandoned mine be dangerous?`],
    zealot => [
        Mood.neutral,
        `Because the mines are said to be haunted. The crystals and the ridge used to be protected by Zamorak's mage, Treus Dayth.`,
    ],
    zealot => [
        Mood.neutral,
        `Dayth failed and fell during an incursion by Saradominists, who then made it into the mines and were able to remove a shard of crystal.`,
    ],
    zealot => [
        Mood.neutral,
        `Zamorak, furious at his mage, condemned Dayth's soul indefinitely to an existence of turmoil in the mines. Dayth's soul is bound to prevent the crystals from ever being reached again.`,
    ],
    zealot => [
        Mood.neutral,
        `Further, Zamorak's then ruler upon the land ordered the slaughter of anyone within the mines and that the mines be sealed.`,
    ],
    execute(() => {
        if (stageOf(player) === Stage.notStarted) {
            player.setQuestProgress(QUEST_ID, Stage.started);
        }
    }),
    options => [
        `Is there any other way into the mines?`,
        [leadTo(anotherWay)],
        `How does a lost artefact that was only legendary help?`,
        [leadTo(onlyLegendary)],
        `Why was everyone in the mines slaughtered?`,
        [leadTo(whySlaughtered)],
        `I must be going now.`,
        [leadTo(mustBeGoing)],
    ],
];

/** What is asked about the mines, his key and himself. */
const anotherWay = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Is there any other way into the mines?`],
    zealot => [
        Mood.happy,
        `Indeed I have found hope that this may be so. By making discreet inquiries I have been led to believe that a second entrance may exist into the mines.`,
    ],
    zealot => [
        Mood.neutral,
        `Further, I have come into possession of a key that will apparently afford entrance to the lower levels of the mines once inside.`,
    ],
    execute(() => update(player, { heardOfKey: true })),
    options => [
        `Where is the second entrance to the mines?`,
        [leadTo(whereIsTheEntrance)],
        `How can you be discreet with THAT star emblazoned on your robes?`,
        [leadTo(howDiscreet)],
        `Can I borrow your key?`,
        [leadTo(borrowTheKey)],
        `How does a lost artefact that was only legendary help?`,
        [leadTo(onlyLegendary)],
        `Why was everyone in the mines slaughtered?`,
        [leadTo(whySlaughtered)],
    ],
];

const whereIsTheEntrance = (): DialogueTree => [
    player => [Mood.quiz, `Where is the second entrance to the mines?`],
    zealot => [
        Mood.confused,
        `Of this I am not yet sure. From what I have been able to gather, it was not originally built for humans to enter by. Where it may be, I am still endeavoring to find out.`,
    ],
    options => [
        `Can I borrow your key?`,
        [leadTo(borrowTheKey)],
        `How does a lost artefact that was only legendary help?`,
        [leadTo(onlyLegendary)],
        `Why was everyone in the mines slaughtered?`,
        [leadTo(whySlaughtered)],
        `I must be going now.`,
        [leadTo(mustBeGoing)],
    ],
];

const borrowTheKey = (): DialogueTree => [
    player => [Mood.quiz, `Can I borrow your key?`],
    zealot => [
        Mood.neutral,
        `I am afraid my task can be entrusted to nobody else. Saradomin has asked me alone to do this. I cannot take the slightest risk of losing this key. The stakes are too high.`,
    ],
    options => [`Please? I'll be very careful with it.`, [leadTo(veryCareful)], `I didn't want that key anyway.`, [leadTo(keyNotWanted)]],
];

const veryCareful = (): DialogueTree => [
    player => [Mood.quiz, `Please? I'll be very careful with it.`],
    zealot => [
        Mood.sad,
        `You know not what you deal with. There is evil in that mine and, whatever your assurances, I cannot risk you falling to the creatures within.`,
    ],
    options => [
        `And you think you'll be safer in the mine than me?`,
        [leadTo(saferThanMe)],
        `I'll trade for it.`,
        [leadTo(tradeForIt)],
        `Pretty pretty please?`,
        [leadTo(prettyPlease)],
        `I didn't want that key anyway.`,
        [leadTo(keyNotWanted)],
    ],
];

const saferThanMe = (): DialogueTree => [
    player => [Mood.quiz, `And you think you'll be safer in the mine than me?`],
    zealot => [Mood.happy, `Of course I'll be safe, my faith in Saradomin protects me.`],
];

const tradeForIt = (): DialogueTree => [
    player => [Mood.quiz, `I'll trade for it.`],
    zealot => [Mood.neutral, `Saradomin provides for my every need. There is nothing you could offer me.`],
];

const prettyPlease = (): DialogueTree => [
    player => [Mood.quiz, `Pretty pretty please?`],
    zealot => [Mood.angry, `Saradomin grant me patience. The answer is no.`],
];

const keyNotWanted = (): DialogueTree => [
    player => [Mood.neutral, `I didn't want that key anyway.`],
    zealot => [Mood.happy, `Witness the goodness of Saradomin, that he has granted you the wisdom to see our positions in perspective.`],
];

const onlyLegendary = (): DialogueTree => [
    player => [Mood.quiz, `How does a lost artefact that was only legendary help?`],
    zealot => [Mood.shifty, `Although the amulet was lost, it is my hope that if I can make it into the mines I can craft another.`],
    options => [
        `Is there any other way into the mines?`,
        [leadTo(anotherWay)],
        `Why was everyone in the mines slaughtered?`,
        [leadTo(whySlaughtered)],
        `I must be going now.`,
        [leadTo(mustBeGoing)],
    ],
];

const whySlaughtered = (): DialogueTree => [
    player => [Mood.quiz, `Why was everyone in the mines slaughtered? Surely it wasn't their fault that the crystals formed?`],
    zealot => [
        Mood.happy,
        `It is said that some of the workers in the mines, merely from being in the presence of these crystals, found themselves bestowed with the love of Saradomin.`,
    ],
    zealot => [
        Mood.sad,
        `The advantage to our cause was considered too great by some within Morytania. They set about mercilessly and brutally killing everyone in the mines rather than risk losing them to us.`,
    ],
    zealot => [Mood.sad, `Such is the treachery of the servants of evil, that they even destroy their own kind without a moments thought.`],
    zealot => [Mood.sad, `The mines are now rumoured to be haunted by the souls of all those brutally and needlessly killed.`],
    options => [
        `Is there any other way into the mines?`,
        [leadTo(anotherWay)],
        `How does a lost artefact that was only legendary help?`,
        [leadTo(onlyLegendary)],
        `I must be going now.`,
        [leadTo(mustBeGoing)],
    ],
];

const mustBeGoing = (): DialogueTree => [
    player => [Mood.neutral, `I must be going now, good luck on your quest.`],
    zealot => [Mood.neutral, `You should believe not in luck, but in the protection of Saradomin. Farewell.`],
];

const howDiscreet = (): DialogueTree => [
    player => [Mood.laugh, `How can you be discreet with THAT star emblazoned on your robes?`],
    zealot => [Mood.angry, `Saradomin watches over me, I am not troubled by those who are not meant to notice.`],
    player => [Mood.quiz, `Even so, you're not exactly keeping quiet about your allegiance are you?`],
    zealot => [Mood.angry, `Saradomin will protect me. Even if I should fall there are many behind me who would stand in my place.`],
    options => [
        `Is that much consolation?`,
        [leadTo(muchConsolation)],
        `I can't see anyone behind you.`,
        [leadTo(nobodyBehindYou)],
        `And I would be one of them. So, can I borrow that key?`,
        [leadTo(oneOfThem)],
        `You're right, I was wrong to doubt Saradomin.`,
        [leadTo(wrongToDoubt)],
        `You're nuts, goodbye.`,
        [leadTo(youAreNuts)],
    ],
];

const muchConsolation = (): DialogueTree => [
    player => [Mood.confused, `Is that much consolation when you get chopped up into little pieces?`],
    zealot => [Mood.neutral, `I would rather be cut into little pieces whilst proclaiming the goodness of Saradomin than hiding my faith.`],
];

const nobodyBehindYou = (): DialogueTree => [
    player => [Mood.confused, `I can't see anyone behind you.`],
    zealot => [
        Mood.happy,
        `Although you may not realise it, Saradomin works quietly in many people, such is the folly of looking with your eyes and not with your heart.`,
    ],
];

const oneOfThem = (): DialogueTree => [
    player => [Mood.quiz, `And I would be one of them. So, can I borrow that key?`],
    zealot => [
        Mood.neutral,
        `I am afraid my task can be entrusted to nobody else. Saradomin has asked me alone to do this. I cannot take the slightest risk of losing this key. The stakes are too high.`,
    ],
];

const wrongToDoubt = (): DialogueTree => [
    player => [Mood.neutral, `You're right, I was wrong to doubt Saradomin.`],
    zealot => [Mood.neutral, `Let not your faith in Saradomin falter, for all else is insignificant.`],
];

const youAreNuts = (): DialogueTree => [player => [Mood.confused, `You're nuts, goodbye.`]];

/** How far the player has come, and what he says when it is done. */
const foundEntrance = (): DialogueTree => [
    player => [Mood.happy, `I've found the second entrance to the mine, I've managed to make it inside.`],
    zealot => [
        Mood.sad,
        `You are foolhardy indeed should you venture inside. The presence of evil is strong within the mines. If you take the risk I shall pray for your safety, although I hold little hope for your safe return.`,
    ],
];

const foundEntranceAndLift = (): DialogueTree => [
    player => [Mood.happy, `I've found the second entrance to the mine, I've managed to make it inside.`],
    player => [Mood.confused, `Unfortunately I need a key to use the lift that goes to the lower levels.  Can you help?`],
    zealot => [
        Mood.quiz,
        `Indeed? My own inquiries have led me into possession of a key. I was informed that this key would apparently afford entrance to the lower levels. It therefore seems likely that this is the key which you seek.`,
    ],
    player => [Mood.happy, `Yes, that sounds like the one. May I borrow it?`],
    zealot => [
        Mood.neutral,
        `I am afraid my task can be entrusted to nobody else. Saradomin has asked me alone to do this. I cannot take the slightest risk of losing this key. The stakes are too high.`,
    ],
    options => [`Please? I'll be very careful with it.`, [leadTo(veryCareful)], `I didn't want that key anyway.`, [leadTo(keyNotWanted)]],
];

const tooDark = (): DialogueTree => [
    player => [Mood.neutral, `I've made it in to the mines. Unfortunately some parts are too dark to navigate.`],
    zealot => [
        Mood.happy,
        `Ah ye of little faith. Let Saradomin guide you even in the darkest places. By his light you may reach your goal.`,
    ],
    player => [Mood.angry, `As much as I respect your fanaticism, that was spectacularly unhelpful.`],
];

const metAGhost = (): DialogueTree => [
    player => [Mood.shock, `G... g... g... ghost!  Scary ghost! Machinery flying everywhere.`],
    zealot => [Mood.angry, `I warned you not to enter those mines. It sounds like you've met Dayth.  You must not go back down there.`],
    options => [`Who did you say Dayth was again?`, [leadTo(whoWasDayth)], `Nonsense, he'll be no match for me.`, [leadTo(noMatchForMe)]],
];

const whoWasDayth = (): DialogueTree => [
    player => [Mood.confused, `Who did you say Dayth was again?`],
    zealot => [Mood.neutral, `Treus Dayth was Zamorak's mage in charge of defending the ridge during the time of the original amulet.`],
    zealot => [
        Mood.neutral,
        `Dayth failed and fell during an incursion by Saradominists, who then made it into the mines and were able to remove a shard of crystal.`,
    ],
    zealot => [
        Mood.neutral,
        `Zamorak, furious at his mage, condemned Dayth's soul indefinitely to an existence of turmoil in the mines. Dayth's soul is bound to prevent the crystals from ever being reached again.`,
    ],
];

const noMatchForMe = (): DialogueTree => [
    player => [Mood.neutral, `Nonsense, he'll be no match for me.`],
    zealot => [
        Mood.neutral,
        `I don't know if you think your persistence makes you heroic, but you must realise it's just going to get you killed.`,
    ],
];

const beatTheGhost = (): DialogueTree => [
    player => [Mood.happy, `I met that Dayth character you talked about. He wasn't as tough as all that.`],
    zealot => [
        Mood.sad,
        `I was afraid this would happen. The fear you must have experienced within those mines has left you delusional. There's no way you could have survived had you actually fought Dayth.`,
    ],
];

const whatPowers = (): DialogueTree => [
    player => [Mood.happy, `What powers does the salve amulet have?`],
    zealot => [
        Mood.neutral,
        `From what I have heard they would be put to best use in the slaying of the evil undead, the zombies and skeletons that walk this land.`,
    ],
    player => [Mood.happy, `Thanks for the tip.`],
];

const madeTheAmulet = (player: Player): DialogueTree => [
    player => [Mood.happy, `I've done it, I've managed to recreate the salve amulet that you spoke of.`],
    ...(stateOf(player).heardOfKey ? hasHisDoubts : hadItBack),
];

const anotherWayDown = (): DialogueTree => [
    player => [Mood.neutral, `I, er... found another way down.`],
    zealot => [
        Mood.angry,
        `Mock me not, this is a serious task I am undertaking. I don't have the time for your halfwitted attempt at humour.`,
    ],
];

const dontBelieveMe = (): DialogueTree => [player => [Mood.angry, `Fine, don't believe me.`]];

const wasInYourPossession = (player: Player): DialogueTree => [
    player => [Mood.happy, `Correction, the key that was in your possession.`],
    zealot => [Mood.shock, `My key, where is it? You stole it?`],
    zealot => [Mood.angry, `Return that key to me now!`],
    ...(player.inventory.has(ZEALOTS_KEY) ? canReturnIt : hasLostIt),
];

const keepsTheKey = (): DialogueTree => [
    player => [Mood.happy, `Actually, maybe I'll just keep hold of it for now.`],
    zealot => [
        Mood.angry,
        `Meddling fool, there are bigger things at stake here than you and your petty thieving intellect can understand.`,
    ],
];

const returnsTheKey = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Ok, I've finished with it now anyway.`],
    execute(() => {
        while (player.removeFirstItem(ZEALOTS_KEY) !== -1) {}
        update(player, { heardOfKey: false });
    }),
    zealot => [Mood.angry, `Good, maybe all is not lost, despite your apparent lack of common sense.`],
    player => [Mood.confused, `Er... you're welcome?`],
];

export const talkToZealot: npcInteractionActionHandler = async ({ player, npc }) => {
    const begins: DialogueTree = isDone(player) ? afterwards : [player => [Mood.neutral, `Hello there.`], ...opening(player)];
    await dialogue([player, { npc, key: 'zealot' }], begins);
};

/** Anybody can, who has been told of the key: no level, and he never notices. */
export const pickZealotsPocket: npcInteractionActionHandler = ({ player }) => {
    if (!stateOf(player).heardOfKey) {
        player.sendMessage(isDone(player) ? "I don't want to annoy him any further." : "I doubt he's got much of value on him.");
        return;
    }
    if (player.inventory.has(ZEALOTS_KEY)) {
        player.sendMessage("I've already picked his pockets.");
        return;
    }
    player.playAnimation(PICKS_POCKET);
    player.playSound(PICK_SOUND);
    player.sendMessage("You pick the zealot's pocket and retrieve a small silvery key.");
    giveOrDrop(player, { itemId: gameId(ZEALOTS_KEY), amount: 1 });
};
