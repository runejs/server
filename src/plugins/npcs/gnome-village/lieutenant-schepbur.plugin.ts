import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Lieutenant Schepbur and his tortoises on the Battlefield of Khazard, by the OSRS wiki's transcript (rev 15096159). The others there and in the
 * Tree Gnome Village are their quest's (quests/tree-gnome-village).
 *
 * UNVERIFIED (MT-20): no source gives his faces, so they are neutral. A recording would settle them.
 */
export default {
    pluginId: 'rs:lieutenant_schepbur',
    hooks: [
        plainTalk('rs:lieutenant_schepbur', [
            npc => [Mood.neutral, `Move into position lads! eh? Who are you and what do you want?`],
            player => [Mood.neutral, `Who are you then?`],
            npc => [Mood.neutral, `Lieutenant Shepbur, commanding officer of the new Armoured Tortoise Regiment.`],
            player => [Mood.neutral, `There's only two tortoises here, that's hardly a regiment.`],
            npc => [
                Mood.neutral,
                `This is just the beginning! Gnome breeders and trainers are already working to expand the number of units. Soon we'll have hundreds of these beauties, nay thousands! And they will not only carry mages and`,
            ],
            npc => [
                Mood.neutral,
                `archers but other fiendish weapons of destruction of gnome devising. An army of giant tortoises will march upon this battlefield and rain the fire of our wrath upon all our enemies! Nothing will be able to stop us!`,
            ],
            player => [Mood.neutral, `Oooookayy...... I'll leave you to it then....`],
        ]),
    ],
} satisfies ContentPlugin;
