import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { claimed, give, hasRoom, mustWaitToClaim, placeOf } from './gifts';
import { type Talk, box, goodbye, player, tutor } from './talk';

/** Mikasi, north of Lumbridge Castle. OSRS's text of February 2020, before it rewrote her, and the server of 2009's. */

type Topic = (talk: Talk) => Promise<void>;

const RUNES = [
    { key: 'rs:mind_rune', kind: 'mind' },
    { key: 'rs:air_rune', kind: 'air' },
] as const;
const RUNES_GIVEN = 30;
/** How far off a player's dropped runes still count: within sight, as on the server of 2009. */
const NEARBY = 15;

/** TU-1, but where the spell book is, 2009's, which fits our window (TU-2). */
const basics: Topic = async talk => {
    await talk.say(player('Can you teach me the basics please?'));
    if (talk.hasDone('rs:rune_mysteries')) {
        await talk.say(tutor('Why certainly! You already know a little about creating runes I see.'));
    }
    await talk.say(
        tutor(
            "You can cast different spells according to what runes you have in your inventory. To start off with you'll need mind runes and air runes. These will allow you to cast Wind Strike like you did in the tutorial.",
        ),
        tutor(
            'Use the spell book icon in the top right of the control panel to see what spells you can cast. If you have the correct runes, the spell will light up.',
        ),
        tutor(
            'Nemarti, the Ranged Combat tutor and I both give out items every 30 minutes, however you must choose whether you want runes or ranged equipment. To claim runes, right-click on me and choose Claim, to claim ranged equipment right-click on the Ranged Combat tutor and select Claim.',
        ),
        tutor(
            'When you have the spell available, click on it once, then click on your target. A good target would be a monster that is below your combat level.',
        ),
        tutor(
            "Try rats in the castle or if you're feeling brave, the goblins to the west of here have been causing a nuisance of themselves.",
        ),
    );
};

/** Before Rune Mysteries 2009's, after it OSRS's: TU-2 both. */
const makingRunes: Topic = async talk => {
    await talk.say(player('Teach me about making runes.'));
    if (!talk.hasDone('rs:rune_mysteries')) {
        await talk.say(
            tutor(
                "I'd talk to the Duke of Lumbridge if I were you. I hear he has an interesting artifact that might just have something to do with Runecrafting. I expect there will be a quest involved too!",
            ),
        );
        return;
    }
    await talk.say(
        tutor(
            "I see that you've already found out about the Rune Essence mines from my friend Aubury in Varrock. So you need to turn that essence into runes, eh?",
        ),
        tutor("As you're fairly new to runecrafting you should start with air runes and mind runes."),
        tutor("You'll need a mind or air talisman before you can begin. This will enable you to find and use the ruins of the altars."),
        tutor('I heard that goblins occasionally drop air talismans when they die - they must be stealing them from somewhere!'),
        tutor('Mind talismans can occasionally be found on imps, if you can kill such a fast-moving creature.'),
        tutor(
            'When you have your talisman, right-click on it and select the Locate option. It will point you in the direction of the ruined altar.',
        ),
        tutor(
            "You'll need some Rune Essence with you before you go looking. When you find the ruined altar, use the talisman on it to be transported to a temple where you can craft your runes.",
        ),
        tutor("Clicking on the temple's altar will imbue your rune essence with the altar's magical property."),
    );
};

/** Whether the player's own dropped runes of a kind lie nearby. */
const droppedNearby = ({ player: { instance, position }, player: owner }: Talk, key: string): boolean => {
    const id = gameId(key);
    for (let x = position.x - NEARBY; x <= position.x + NEARBY; x++) {
        for (let y = position.y - NEARBY; y <= position.y + NEARBY; y++) {
            const { worldItems } = instance.getTileModifications(new Position(x, y, position.level)).mods;
            if (worldItems.some(item => item.itemId === id && item.owner === owner && !item.removed)) {
                return true;
            }
        }
    }
    return false;
};

/**
 * "30 mind runes and 30 air runes ... on a thirty minute timer", and "runes of each type if you do not have any of them
 * already" (Jagex, October 2006). The refusal for the half hour is TU-1, the other lines TU-2.
 */
export const claimFromMagicTutor: Topic = async talk => {
    if (mustWaitToClaim(talk.player)) {
        await talk.say(
            tutor(
                'I work with the Ranged Combat tutor to give out consumable items that you may need for combat such as arrows and runes. However we have had some cheeky people try to take both!',
            ),
            tutor(
                'So, every half an hour, you may come back and claim either arrows OR runes, but not both. Come back in a while for runes, or simply make your own.',
            ),
        );
        return;
    }
    const dropped = RUNES.find(({ key }) => droppedNearby(talk, key));
    if (dropped) {
        await talk.say(
            tutor(`Someone seems to have dropped some ${dropped.kind} runes on the floor, perhaps you should pick them up to use them.`),
        );
        return;
    }
    // Given before a word is said, so walking off half way loses none of them
    const lines = RUNES.map(({ key, kind }) => {
        if (placeOf(talk.player, key)) {
            return tutor(`You have some ${kind} runes already!`);
        }
        if (!hasRoom(talk.player)) {
            return tutor(`If you had enough space in your inventory I'd give you some ${kind} runes, come back when you do.`);
        }
        give(talk.player, key, RUNES_GIVEN);
        claimed(talk.player);
        return box(key, `Mikasi gives you ${RUNES_GIVEN} ${kind} runes.`);
    });
    await talk.say(...lines);
};

export const magicTutor: Topic = async talk => {
    const topic = await talk.ask<Topic>([
        ['Can you teach me the basics please?', basics],
        ['Teach me about making runes.', makingRunes],
        ['Goodbye.', goodbye],
    ]);
    await topic(talk);
};
