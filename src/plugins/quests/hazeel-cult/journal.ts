import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { MARK, Stage, isForHazeel, owns } from './stages';

/**
 * Lost City 377's hazeelcult_journal.rs2, from pictures, Old School before 2023 and RuneScape 3; and from Alomone's talk on that the poison only
 * killed the dog, which RuneScape's page has and Lost City's does not (JN-3).
 *
 * UNVERIFIED (CQ-118): every page: none of 2006 is known. A picture of each would settle it.
 */
const agreed = done('I spoke to Sir Ceril Carnillean at his house, and\nagreed to help him investigate the theft of a\nfamily heirloom.');
const met = journal(agreed, done("I found a member of the cult called Clivet at the entrance\nto the cult's hideout, south of Ardougne."));

const refused = done(
    'He told me a pack of lies about the Carnilleans, then asked\nme to join the cult. Obviously, I refused.\nI was still no closer to recovering the missing armour',
);
const tookArmour = done(
    'I managed to enter the hideout, kill the cult leader and\nretrieve the armour. I discovered that Jones the Butler\nwas secretly a member of the cult and a traitor.',
);
const notBelieved = done(
    "I returned the armour, but Ceril didn't believe Jones was\ninvolved with the cult and was responsible for the theft.",
);

const poisoned = done(
    'Having decided to assist the cult in their mission\nto revive Hazeel, I have poisoned some food to\ntry and poison the Carnilleans.',
);
const killedTheDog = done(
    'Having decided to assist the cult in their mission to revive Hazeel, I tried to poison the Carnilleans but instead only managed to kill their pet dog.',
);
const hasFailed = done('I spoke to Clivet and he told me that I had failed, but he\ngave me an amulet anyway.');
const tookRafts = done('Then I managed to take the sewer rafts to the cult hideout.');
const foundScroll = done('I found the scroll needed to revive Hazeel in a secret\ncompartment upstairs at the Carnillean Mansion.');

export const CULT_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: `I can start this quest by talking to ${red('Sir Ceril Carnillean')} at\nthe house due ${red('West')} of ${red('Ardougne Zoo')}`,
    [Stage.started]: journal(
        agreed,
        `The ${red('Cult')} who were responsible live in a cave ${red('South')} of the\n${red('Carnillean Mansion near the start of the forest')}`,
    ),
    [Stage.metClivet]: journal(
        met,
        `He told me a pack of lies about the Carnilleans, then asked\nme to join the cult. Obviously, I refused.\nI was still no closer to recovering the ${red('missing armour')}`,
    ),
    [Stage.tookSide]: (player: Player) =>
        isForHazeel(player)
            ? journal(
                  met,
                  `${red('Clivet')} told me the truth about the ${red('Carnilleans')},\nand I decided I would help them in their\nrevenge. He gave me some ${red('poison')} to put into\nthe ${red("family's food")}`,
              )
            : journal(
                  met,
                  refused,
                  `After speaking to him, he jumped onto a ${red('raft')} and headed\ninto the ${red('sewer system')}. I need to find a way to follow.`,
              ),
    [Stage.pouredPoison]: (player: Player) =>
        owns(player, MARK)
            ? journal(
                  met,
                  poisoned,
                  hasFailed,
                  `By turning the ${red('sewer valves')} in the directions shown by the\n${red('amulet')}, I can take the ${red('sewer raft')} to the hideout`,
              )
            : journal(met, poisoned, `I should report back to ${red('Clivet')}.`),
    [Stage.didTask]: (player: Player) =>
        isForHazeel(player)
            ? journal(
                  met,
                  killedTheDog,
                  hasFailed,
                  tookRafts,
                  `${red('Alomone')} told me to find a ${red('spell scroll')} that is hidden\nsomewhere within the ${red('Carnillean household')}`,
              )
            : journal(met, refused, tookArmour, `I should return ${red("Ceril's armour")} and tell him about ${red('Jones')}`),
    [Stage.gaveOrFound]: (player: Player) =>
        isForHazeel(player)
            ? journal(
                  met,
                  killedTheDog,
                  hasFailed,
                  tookRafts,
                  foundScroll,
                  `I should take the scroll to ${red('Alomone')} so they can\nperform the ceremony to revive ${red('Hazeel')} and get my\n${red('reward.')}`,
              )
            : journal(
                  met,
                  refused,
                  tookArmour,
                  notBelieved,
                  `I have to find some ${red('evidence')} linking ${red('Butler Jones')} to the\n${red('Cult')} so that I can ${red('clear my name')} and claim my ${red('reward')}`,
              ),
    complete: (player: Player) =>
        isForHazeel(player)
            ? journal(
                  met,
                  killedTheDog,
                  hasFailed,
                  tookRafts,
                  foundScroll,
                  done(
                      'I gave Alomone the scroll from the Carnillean Mansion\nand helped perform the revivification of Hazeel.\nI was rewarded for all of my help in returning Hazeel\nto his followers.',
                  ),
                  QUEST_COMPLETE,
              )
            : journal(
                  met,
                  refused,
                  tookArmour,
                  notBelieved,
                  done(
                      'I found undeniable evidence that the Butler was involved\nwith the cult and gave it to Ceril. My name was cleared\nand I graciously accepted the reward for all of my help.',
                  ),
                  '',
                  '',
                  QUEST_COMPLETE,
              ),
};
