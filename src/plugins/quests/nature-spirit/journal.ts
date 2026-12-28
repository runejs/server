import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { FUNGUS, JOURNAL, SICKLE, Stage, stateOf } from './stages';

/**
 * Lost City 377's druidspirit_journal.rs2, line for line, but for its slip "pesuading", for which RuneScape has "persuading" (JN-2).
 *
 * UNVERIFIED (CQ-113): all of it; Lost City names no source. That Level 15 Herblore stands beside the Crafting is Jagex's page of 2 November 2006
 * (settled, coordinator, 25 December 2026). A picture of each page would settle it.
 */
const agreed = done("After talking to Drezel in the temple of Saradomin I've\nagreed to look for a Druid called Filliman Tarlock.");
const found = done("I've found a spirit in the swamp which I think might be\nFilliman Tarlock.");
const communicated = done("I've communicated with Filliman using the amulet of\nghostspeak.");
const convinced = done(
    "I managed to convince Filliman that he's a ghost.\nFilliman is looking for his journal to help him plan what his\nnext step is.",
);
const gaveJournal = done("I've given Filliman his journal. I wonder what he plans to do\nnow?");
const helps = done(
    "I've agreed to help Filliman become a nature spirit.\nI need to find 'something from nature', 'something of\nfaith' and 'something of the spirit-to-become freely given'.",
);
const gaveSpell = done("Filliman gave me a 'bloom' spell to cast in the swamp.\nWith the bloom spell I can collect 'Something of nature.'");
const wasBlessed = done("I've been blessed at the temple by Drezel.");
const cast = done("I've cast the bloom spell in the swamp.");
const collected = done('I collected a Mort Myre Fungi.');
const hasAll = done('I managed to get all the required items that Filliman\nasked for.');
const canCast = done('He says that he can cast the spell now which will transform\nhim into a Nature Spirit.');
const entered = done('I entered Fillimans grotto as he asked me to.');
const transformed = done(
    'Filliman has turned into a nature spirit, it was an impressive\ntransformation!\nFilliman says he can help me to defeat the ghasts.',
);
const blessedSickle = done('Filliman has blessed the silver sickle for me.');
const castSickle = done('I cast the bloom spell in the swamp.');
const bounty = done('I collected some bloomed items from the swamp.');
const inPouch = done('I collected some bloomed items from the swamp and put\nthem into a druid pouch.');
const oneDead = done('The druid pouch made a ghast appear which I attacked and\nkilled.');
const twoDead = done("I've killed two ghasts now.");
const threeDead = done("I've killed three ghasts now.");

const toMirror = [agreed, found, communicated];
const toJournal = [...toMirror, convinced, gaveJournal];
const toSpell = [...toJournal, helps];
const toBlessing = [...toSpell, gaveSpell, wasBlessed];
const toFungus = [...toBlessing, cast, collected];
const toRitual = [...toFungus, hasAll, canCast];
const toChange = [...toRitual, entered, transformed];
const toSickle = [...toChange, blessedSickle];
const toPouch = [...toSickle, castSickle, bounty, inPouch];

const lookingForHim = journal(
    agreed,
    `I need to look for ${red('Filliman Tarlock')} in the ${red('Swamps')} of Mort Myre. I should be wary of the ${red('Ghasts')}.`,
);
const inHisGrotto = `${red('Filliman')} asked me to meet him in his ${red('grotto')}.`;
const threeGhasts = `${red('Filliman')} asked me to kill ${red('three ghasts')}.`;

const withFungus = (player: Player): string => {
    const { onNatureStone, onSpiritStone } = stateOf(player);
    const nature = onNatureStone
        ? done("The Mort Myre Fungi was absorbed into the nature stone\nI think I have collected 'something of nature.'")
        : player.inventory.has(FUNGUS)
          ? `I have a ${red('Mort Myre Fungi')}, I hope this is what ${red('Filliman')} wanted.`
          : `I need to collect '${red('something of nature')}'.`;
    const spirit = onSpiritStone
        ? done(
              "The spell scroll was absorbed into the spirit stone I think I\nhave collected 'something of spirit-to-become freely\ngiven.'",
          )
        : `I need to find :\n'${red('Something of the spirit-to-become freely given.')}'`;
    return journal(...toFungus, nature, `I need to find '${red('Something with faith')}'`, spirit);
};

const needs = (has: boolean, what: string): string => (has ? done(what) : red(what));

export const SPIRIT_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: (player: Player) =>
        journal(
            `I can start this quest by speaking to ${red('Drezel')} in the ${red('Mausoleum')} beneath ${red('Paterdomus')}.`,
            '',
            'This quest has the following requirements:',
            needs(questProgressOf(player, 'rs:the_restless_ghost') === 'complete', 'The Restless Ghost'),
            needs(questProgressOf(player, 'rs:priest_in_peril') === 'complete', 'Priest in Peril'),
            '',
            'The following are also recommended:',
            needs(player.skills.getLevel('crafting') >= 18, 'Level 18 Crafting'),
            needs(player.skills.getLevel('herblore') >= 15, 'Level 15 Herblore'),
        ),
    [Stage.started]: lookingForHim,
    [Stage.enteredSwamp]: lookingForHim,
    [Stage.onlyMoans]: journal(agreed, found, `I can't really communicate with this ${red('spirit')}.`),
    [Stage.spokeWithFilliman]: journal(
        ...toMirror,
        `I think I need to convince this poor fellow ${red('Tarlock')} that he's actually ${red('dead')}!`,
    ),
    [Stage.shownMirror]: (player: Player) =>
        player.inventory.has(JOURNAL)
            ? journal(
                  ...toMirror,
                  convinced,
                  done('Perhaps I should try to help Filliman to find his journal?'),
                  `I've found ${red("Filliman's journal")}, perhaps ${red('Filliman')} is still looking for it?`,
              )
            : journal(...toMirror, convinced, `Perhaps I should try to help ${red('Filliman')} to find his ${red('journal')}?`),
    [Stage.givenJournal]: journal(...toJournal, `${red('Filliman')} might need ${red('my help')} with his ${red('plan')}.`),
    [Stage.hasSpell]: journal(
        ...toSpell,
        `${red('Filliman')} gave me a '${red('bloom')}' spell but I need to be ${red('blessed')} at the ${red('temple')} before I can cast it. I am supposed to collect '${red('something from nature')}'.`,
    ),
    [Stage.blessed]: journal(...toBlessing, `I need to collect '${red('something of nature.')}'`),
    [Stage.castSpell]: journal(...toBlessing, cast, `I need to collect '${red('something of nature.')}'`),
    [Stage.pickedFungus]: withFungus,
    [Stage.shownFungus]: withFungus,
    [Stage.stonesWorked]: journal(...toRitual, inHisGrotto),
    [Stage.enteredGrotto]: journal(...toRitual, entered, inHisGrotto),
    [Stage.transformed]: (player: Player) =>
        player.inventory.has(SICKLE)
            ? journal(
                  ...toChange,
                  done('I have the silver sickle that Filliman asked me to get.'),
                  `I need to take this ${red('silver sickle')} back to ${red('Filliman')}.`,
              )
            : journal(...toChange, `${red('Filliman')} asked me to get a ${red('silver sickle')}.`),
    [Stage.sickleBlessed]: journal(...toSickle, `I need to use the ${red('sickle')} to make the swamp bloom.`),
    [Stage.castSickle]: journal(...toSickle, castSickle, `${red('Filliman')} said something about collecting '${red('natures bounty')}'.`),
    [Stage.pickedWithSickle]: journal(
        ...toSickle,
        castSickle,
        bounty,
        `${red('Filliman')} said something about a '${red('druid pouch')}' perhaps this will help with the ${red('ghasts')}.`,
    ),
    [Stage.filledPouch]: journal(...toPouch, threeGhasts),
    [Stage.killedOne]: journal(...toPouch, oneDead, threeGhasts, `I've killed ${red('one')} ghast, I have another ${red('two')} to kill.`),
    [Stage.killedTwo]: journal(
        ...toPouch,
        oneDead,
        twoDead,
        threeGhasts,
        `I've killed ${red('two')} ghasts, I have another ${red('one')} to kill.`,
    ),
    [Stage.killedThree]: journal(
        ...toPouch,
        oneDead,
        twoDead,
        threeDead,
        `I should tell ${red('Filliman')} that I've killed the ${red('three ghasts')}.`,
    ),
    complete: journal(
        done(
            'Drezel, a priest of Saradomin, asked me to look for the\ndruid Filliman Tarlock in the swamps of Mort Myre. However\nFilliman had been slain and appeared as a ghost. After\npersuading Filliman that he was in fact dead I helped him to\nmake a transformation into a Nature Spirit.',
        ),
        '',
        done(
            'In return for this help Filliman blessed a silver sickle and\nshowed me how to defeat the ghasts of Mort Myre.\nHe also gave me some skill experience in crafting,\nhitpoints and defence.',
        ),
        QUEST_COMPLETE,
    ),
};
