import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { waitsThere } from '@plugins/quests/waits-there';
import { notes } from './stages';

/** The five stone tablets, on Lost City's `stone`, and the inscription of the well before the great doors, on its scroll. */
const STONE = { screen: 221, firstLine: 3 };
const SCROLL = { screen: 220, firstLine: 1 };
const LINES = 12;

const TABLETS: Record<number, string[]> = {
    3295: [
        'All those who thirst for knowledge,',
        'Bow down to the lord.',
        'All you that crave eternal life,',
        'Come and meet your god.',
        'For no man nor beast',
        'can cast a spell',
        'against the wake of eternal hell.',
    ],
    3296: [
        'Most men do live in fear of death',
        'that it might steal their soul.',
        'Some work and pray,',
        'to shield their life',
        'from the ravages of the cold.',
        'But only those who embrace the end',
        'can truly make their life extend.',
        'And when all hope begins to fade',
        'look above and use nature',
        'as your aid.',
    ],
    3297: [
        'And now our God has given us',
        'one who is from our own.',
        'A saviour who once sat upon',
        "his father's glorious throne.",
        'It is in your name that we',
        'will lead the attack,',
        'Iban, Son of Zamorak!',
    ],
    3298: [
        'Here lies the sacred well,',
        "entrance to Iban's hell.",
        'He blesses all his disciples keen.',
        "'We bathe in pure evil' they yell.",
        'The force of darkness is strong,',
        'the wait for morning forever long.',
        'If a light should break the night',
        'the dark will rise to win the fight.',
    ],
    3299: [
        'Leave this battered corpse be,',
        'for now he lives as spirit alone.',
        'Turn and leave, run and flee',
        'before the Soulless writhe and moan.',
        'It is the soil that shall rise',
        'to turn away the mites and flies.',
        'Only as flesh becomes ash,',
        'and wood becomes dust,',
        "will Iban's corpse embrace",
        "nature's eternal lust.",
    ],
};
export const TABLET_IDS = Object.keys(TABLETS).map(Number);

const shows = (player: Player, { screen, firstLine }: typeof STONE, lines: string[]): void => {
    for (let line = 0; line < LINES; line++) {
        player.modifyWidget(screen, { childId: firstLine + line, text: lines[line] ?? '' });
    }
    player.interfaceState.openWidget(screen, { slot: 'screen', multi: false });
};

export const readsTablet = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage('The writing seems to have been scratched');
    player.sendMessage('into the rock with bare hands, it reads...');
    if (await waitsThere(player, 1)) {
        shows(player, STONE, TABLETS[object.objectId]);
    }
};

const INSCRIPTION = [
    '',
    'While I sense the beating of a',
    'good heart I will not open.',
    'Feed me three crests of the blessed',
    "and the creature's remains,",
    'throw them to me as an offering...',
    'a gift of hatred, a token.',
    'Then finally rejoice as all goodness',
    'dies in my flames.....',
];
export const readsInscription = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage('You search the stone structure...');
    if (!(await waitsThere(player, 0))) {
        return;
    }
    player.sendMessage('On the side you find an old inscription,');
    player.sendMessage('It reads...');
    if (await waitsThere(player, 1)) {
        notes(player, { readWell: true });
        shows(player, SCROLL, INSCRIPTION);
    }
};
