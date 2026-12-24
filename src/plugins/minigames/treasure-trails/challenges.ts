import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { askNumber } from '@plugins/npcs/ask-number';
import { Mood } from '@plugins/quests/mesanim';
import type { Challenge, Line, Scroll } from './scrolls';
import { scrollOf } from './scrolls';
import { showItem, solve } from './trail';

/**
 * Those who want a question answered before they give the next scroll: they hand it over on a scroll of its own, and ask for the number at the next
 * talk (Lost City 377's trail_challengenpc_prompt). A wrong one costs nothing.
 */
const mood = (name: string) => Mood[name as keyof typeof Mood];

const said = ({ mood: how, line }: Line, byPlayer = false): DialogueTree =>
    byPlayer ? [player => [mood(how), line]] : [them => [mood(how), line]];

const handOver = async (player: Player, npc: Npc, { scroll, opening, box }: Challenge): Promise<void> => {
    if (
        opening.length &&
        !(await dialogue(
            [player, { npc, key: 'them' }],
            opening.flatMap(line => said(line, line.who === 'player')),
        ))
    ) {
        return;
    }
    giveOrDrop(player, { itemId: scroll, amount: 1 });
    await showItem(player, scroll, box);
};

export const askChallenge = async (player: Player, npc: Npc, scroll: Scroll): Promise<void> => {
    const { box, challenge } = scroll.talk!;
    const { scroll: question, answer, ask, right, wrong } = challenge!;
    if (!player.inventory.has(question)) {
        return handOver(player, npc, challenge!);
    }
    const talk = (line: Line): Promise<boolean> => dialogue([player, { npc, key: 'them' }], said(line));
    if (!(await talk(ask))) {
        return;
    }
    const given = await askNumber(player);
    if (given === null) {
        return;
    }
    if (given !== answer) {
        await (wrong ? talk(wrong) : Promise.resolve());
        return;
    }
    if (right && !(await talk(right))) {
        return;
    }
    const slot = player.inventory.findIndex(question);
    if (slot === -1 || !player.inventory.has(scroll.scroll)) {
        return;
    }
    player.removeItem(slot);
    await solve(player, scrollOf(scroll.scroll)!, scroll.scroll, box);
};
