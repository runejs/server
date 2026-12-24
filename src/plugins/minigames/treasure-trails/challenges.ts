import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { askNumber } from '@plugins/npcs/ask-number';
import { Mood } from '@plugins/quests/mesanim';
import { forgetPuzzle, isWhole } from './puzzle.plugin';
import type { Challenge, Line, Scroll } from './scrolls';
import { scrollOf } from './scrolls';
import { showItem, solve } from './trail';

/**
 * Those who want a question answered before they give the next scroll: they hand it over on a scroll of its own, and ask for the number at the next
 * talk (Lost City 377's trail_challengenpc_prompt). A wrong one costs nothing.
 */
const mood = (name: string) => Mood[name as keyof typeof Mood];

/** The parrot on Cap'n Izzy's shoulder: it is the bird that has the question. */
const PARROT = 4535;

const talk = (player: Player, npc: Npc, lines: (Line & { who?: string })[]): Promise<boolean> =>
    dialogue(
        [player, { npc, key: 'them' }, { npc: PARROT, key: 'parrot' }],
        lines.flatMap(({ mood: how, line, who }): DialogueTree => {
            if (who === 'player') {
                return [player => [mood(how), line]];
            }
            return who === 'parrot' ? [parrot => [mood(how), line]] : [them => [mood(how), line]];
        }),
    );

const handOver = async (player: Player, npc: Npc, itemId: number, opening: (Line & { who?: string })[], box: string): Promise<void> => {
    if (opening.length && !(await talk(player, npc, opening))) {
        return;
    }
    giveOrDrop(player, { itemId, amount: 1 });
    await showItem(player, itemId, box);
};

/** Takes the question or the puzzle back, and gives the next scroll for the one that led here. */
const takeBack = async (player: Player, itemId: number, scroll: Scroll): Promise<void> => {
    const slot = player.inventory.findIndex(itemId);
    if (slot === -1 || !player.inventory.has(scroll.scroll)) {
        return;
    }
    player.removeItem(slot);
    await solve(player, scrollOf(scroll.scroll)!, scroll.scroll, scroll.talk!.box);
};

export const askChallenge = async (player: Player, npc: Npc, scroll: Scroll): Promise<void> => {
    const { scroll: question, answer, opening, box, by: who, ask, right, wrong } = scroll.talk!.challenge!;
    if (!player.inventory.has(question)) {
        return handOver(player, npc, question, opening, box);
    }
    if (!(await talk(player, npc, [{ ...ask, who }]))) {
        return;
    }
    const given = await askNumber(player);
    if (given === null) {
        return;
    }
    const reply = given === answer ? right : wrong;
    if (reply && !(await talk(player, npc, [{ ...reply, who }]))) {
        return;
    }
    if (given === answer) {
        await takeBack(player, question, scroll);
    }
};

const FORGOTTEN: (Line & { who?: string })[] = [
    { who: 'player', mood: 'neutral', line: `I don't have the puzzle box with me.` },
    { mood: 'angry', line: `That's not much use - go and fetch it!` },
];
const GOBLINS_FORGOTTEN = [FORGOTTEN[0], { mood: 'goblin', line: 'That not much use - human go fetch it!' }];

/** Somebody with a puzzle: they give the box, and the next scroll once the picture in it is whole (Lost City 377's oziach.rs2 and others). */
export const askPuzzle = async (player: Player, npc: Npc, scroll: Scroll): Promise<void> => {
    const { box, picture, opening, given, wrong, right } = scroll.talk!.puzzle!;
    if (!player.inventory.has(box)) {
        if (player.bank.has(box)) {
            await talk(player, npc, opening.mood === 'goblin' ? GOBLINS_FORGOTTEN : FORGOTTEN);
            return;
        }
        forgetPuzzle(player);
        return handOver(player, npc, box, [opening], given);
    }
    if (!isWhole(player, picture)) {
        await talk(player, npc, [wrong]);
        return;
    }
    const line = right.line.replace('{mister/miss}', player.appearance.gender === 0 ? 'mister' : 'miss');
    if (await talk(player, npc, [{ ...right, line }])) {
        await takeBack(player, box, scroll);
    }
};
