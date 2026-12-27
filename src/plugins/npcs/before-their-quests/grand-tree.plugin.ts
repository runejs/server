import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/** Glough in his tree house, to somebody who has not begun The Grand Tree: Lost City 377's glough.rs2; OSRS's Transcript:Glough matches. */
export default {
    pluginId: 'rs:before_the_grand_tree',
    hooks: [
        plainTalk('rs:glough', [
            player => [Mood.happy, `Hello there!`],
            npc => [Mood.angry, `You shouldn't be here human!`],
            player => [Mood.sad, `What do you mean?`],
            npc => [Mood.angry, `The Gnome Stronghold is for gnomes alone!`],
            player => [Mood.angry, `Surely not!`],
            npc => [Mood.angry, `We don't need your sort round here!`],
            text => `He doesn't seem very nice!`,
        ]),
    ],
} satisfies ContentPlugin;
