import { type Area, areaContains } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';
import { decodeCoord } from '../core/areas';

/**
 * Where a multicannon may not be set up, and what is said there. That it may not, in the Slayer Tower, the Slayer Dungeon, the TzHaar's
 * fights, the Zogres' burial grounds and Mort Myre, is the RuneScape wiki's of 4 March 2007; in the dwarves' mines, the shades' tombs
 * and Castle Wars, of 30 April 2007; at Pest Control Jagex's own (article 2531); the banks, the Party Room, the Duel Arena and the Fight
 * Arena are Lost City 377's (cannon_setup.rs2), with the tiles of all of these last and of the dwarves'.
 *
 * UNVERIFIED (CB-51): the words, OSRS's. No film of 2005-07 has shown one refused.
 */
const between = (from: string, to: string): Area => {
    const low = decodeCoord(from);
    const high = decodeCoord(to);
    return { x: low.x, y: low.y, w: high.x - low.x + 1, h: high.y - low.y + 1, level: low.level === high.level ? low.level : undefined };
};
const square = (x: number, y: number): Area => ({ x: x * 64, y: y * 64, w: 64, h: 64 });
const within = (minX: number, minY: number, maxX: number, maxY: number): Area => ({
    x: minX,
    y: minY,
    w: maxX - minX + 1,
    h: maxY - minY + 1,
});

const HERE = "You can't set up a cannon here.";

const FORBIDDEN: { says: string; areas: Area[] }[] = [
    {
        says: "The dwarves won't be happy if you set up a cannon here.",
        areas: [
            between('0_46_53_35_25', '0_47_53_63_63'),
            between('0_47_54_0_0', '0_47_54_63_63'),
            between('0_46_153_0_12', '0_47_153_63_63'),
            between('0_46_153_55_0', '0_47_153_63_12'),
            between('0_47_152_0_0', '0_47_153_63_63'),
        ],
    },
    { says: "Party Pete won't be happy if you set up a cannon here.", areas: [within(2729, 3460, 2746, 3476)] },
    { says: "The TzHaar won't be happy if you set up a cannon here.", areas: [square(37, 79), square(37, 80), square(38, 80)] },
    { says: "A strange magical force won't let you set up a cannon here.", areas: [within(3403, 3529, 3453, 3581)] },
    { says: 'The air is too dank for you to set up a cannon here.', areas: [square(42, 156), square(43, 156)] },
    { says: "The ogres won't be happy if you set up a cannon here.", areas: [square(38, 47)] },
    { says: 'The ground is too soft for you to set up a cannon here.', areas: [square(37, 147), square(38, 147)] },
    { says: 'It is not permitted to set up a cannon inside the Fight Arena.', areas: [between('0_40_49_21_15', '0_40_49_46_35')] },
    {
        says: HERE,
        areas: [
            // Mort Myre, south of its fence
            within(3400, 3264, 3519, 3457),
            // The shades' tombs
            square(54, 151),
            // Castle Wars: the battlefield and its bases, and what lies under them
            square(37, 48),
            square(37, 148),
            // Pest Control's island
            square(41, 40),
            // The Duel Arena's rings and walkways
            within(3328, 3203, 3393, 3325),
        ],
    },
    {
        // Banks
        says: HERE,
        areas: [
            between('0_50_53_53_33', '0_50_53_53_35'),
            between('0_50_53_50_24', '1_50_53_57_32'),
            between('0_49_53_44_41', '1_49_53_54_55'),
            between('0_51_49_1_25', '0_51_49_8_37'),
            between('0_48_50_16_40', '0_48_50_25_46'),
            between('0_47_52_3_29', '0_47_52_6_30'),
            between('0_47_52_1_25', '0_47_52_13_28'),
            between('0_46_52_1_38', '0_46_52_3_45'),
            between('0_46_52_4_38', '0_46_52_5_41'),
            between('0_48_54_19_32', '0_48_54_26_43'),
            between('0_42_54_33_34', '1_42_54_42_41'),
            between('0_42_54_36_31', '0_42_54_39_33'),
            between('0_43_53_54_46', '0_43_53_60_53'),
            between('0_40_48_49_16', '0_40_48_56_25'),
        ],
    },
];

/** What keeps a cannon from being set up at a place, or undefined where one may be. */
export const refusalAt = (position: Position): string | undefined =>
    FORBIDDEN.find(({ areas }) => areas.some(area => areaContains(area, position)))?.says;

/** For a place that is not the world's own ground: a private copy of one, which closes with whatever stands in it. */
export const REFUSED_IN_COPIES = HERE;
