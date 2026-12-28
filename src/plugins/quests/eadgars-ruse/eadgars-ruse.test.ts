import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { ROUND_GUARDS, onRound, roundOf, seenFrom } from '@plugins/world/trollheim/storeroom-rounds';
import { EADGARS_RUSE_JOURNAL } from './journal';
import { hasGoutweedForHim, wantsClothes, workFor } from './sanfew';
import { QUEST_ID, Stage, comesTo, eadgarsRuseVarps, notes, notesOf, stageOf } from './stages';

const TROLL_STRONGHOLD = 'rs:troll_stronghold';

const playerAt = (
    progress: QuestKey,
    {
        holds = [],
        banked = [],
        herblore = 31,
        freedGodric = true,
    }: Partial<Record<'holds' | 'banked', string[]>> & { herblore?: number; freedGodric?: boolean } = {},
): Player => {
    const quests: Record<string, { progress: QuestKey; complete: boolean; metadata: Record<string, unknown> }> = {
        [QUEST_ID]: { progress, complete: progress === 'complete', metadata: {} },
        [TROLL_STRONGHOLD]: { progress: freedGodric ? 'complete' : 40, complete: freedGodric, metadata: {} },
    };
    const has = (key: string) => holds.includes(key);
    return {
        quests: Object.entries(quests).map(([questId, quest]) => Object.assign(quest, { questId })),
        getQuest: (id: string) => quests[id],
        setQuestProgress: (id: string, to: QuestKey) => Object.assign(quests[id], { progress: to, complete: to === 'complete' }),
        sendQuestVarps: () => undefined,
        inventory: { has },
        hasItemOnPerson: has,
        bank: { has: (key: string) => banked.includes(key) },
        skills: { herblore: { levelForExp: herblore } },
    } as unknown as Player;
};
const pageOf = (player: Player): string => {
    const page = EADGARS_RUSE_JOURNAL[player.getQuest(QUEST_ID).progress]!;
    return (typeof page === 'function' ? (page(player) as string) : page).replace(/<[^>]+>/g, '').replace(/\n/g, ' ');
};

describe("Eadgar's Ruse", () => {
    it('goes on only, and not for whoever has not begun it', () => {
        const stranger = playerAt(Stage.notStarted);
        expect(comesTo(stranger, Stage.metEadgar)).toBe(false);
        const player = playerAt(Stage.metBoth);
        expect([comesTo(player, Stage.started), stageOf(player)]).toEqual([false, Stage.metBoth]);
        expect([comesTo(player, Stage.needsParrot), stageOf(player)]).toEqual([true, Stage.needsParrot]);
    });

    it('is offered by Sanfew to whoever has done the ritual and freed Godric, and by 31 Herblore of their own', () => {
        const offers = (player: Player, ritualDone = true): number => workFor(player, ritualDone)?.length ?? 0;
        expect(offers(playerAt(Stage.notStarted))).toBeGreaterThan(5);
        expect(offers(playerAt(Stage.notStarted, { herblore: 30 }))).toBe(1);
        expect(offers(playerAt(Stage.notStarted), false)).toBe(0);
        expect(offers(playerAt(Stage.notStarted, { freedGodric: false }))).toBe(0);
        expect(offers(playerAt(Stage.started))).toBe(0);
        expect(offers(playerAt('complete'))).toBe(0);
    });

    it('sends for clothes only who has none and has given none', () => {
        expect(wantsClothes(playerAt(Stage.bringsThings))).toBe(true);
        expect(wantsClothes(playerAt(Stage.hidParrot))).toBe(false);
        expect(wantsClothes(playerAt(Stage.bringsThings, { banked: ['rs:dirty_robe'] }))).toBe(false);
        const gave = playerAt(Stage.bringsThings);
        notes(gave, { gaveRobe: true });
        expect(wantsClothes(gave)).toBe(false);
    });

    it('takes goutweed for the ritual only of whom it was asked and who has been in the storeroom', () => {
        const holds = ['rs:goutweed'];
        expect(hasGoutweedForHim(playerAt(Stage.unlockedStoreroom, { holds }))).toBe(true);
        expect(hasGoutweedForHim(playerAt(Stage.gaveFakeMan, { holds }))).toBe(false);
        expect(hasGoutweedForHim(playerAt('complete', { holds }))).toBe(false);
    });

    it('has its stage in varp 335, and what was told and brought in the bits of 336', () => {
        const player = playerAt(Stage.bringsThings);
        notes(player, { heardOfPineapple: true, chickens: 5, grain: 10 });
        expect(eadgarsRuseVarps(player.getQuest(QUEST_ID) as never, player)).toEqual([
            { varp: 335, value: 70 },
            { varbit: 6, value: 0 },
            { varbit: 9, value: 1 },
            { varbit: 7, value: 5 },
            { varbit: 8, value: 10 },
        ]);
        expect(eadgarsRuseVarps(playerAt('complete').getQuest(QUEST_ID) as never, playerAt('complete'))[0].value).toBe(110);
        expect(notesOf(player).chickens).toBe(5);
    });

    // Quest guide 77, as of 29 July 2006
    it.each([
        [Stage.needsParrot, 'The Troll Cook will tell me how to find goutweed if I bring him a tasty human. Mad Eadgar has a plan.'],
        [Stage.hidParrot, 'I got the parrot Eadgar wanted. I hid the parrot under the rack in the Troll Prison.'],
        [Stage.needsPotion, 'Eadgar wants to make a fake human to give the troll cook. I gave Eadgar everything he needed.'],
        [Stage.needsParrotBack, 'I made the Troll potion and gave it to Mad Eadgar.'],
        [Stage.hasFakeMan, 'I fetched the parrot back from the Troll prison rack and gave it to Eadgar.'],
        [
            Stage.unlockedStoreroom,
            "I got Eadgar's fake man and gave it to the troll cook. The troll cook told me the key to the storeroom is in a fake bottom in the kitchen drawers.",
        ],
        [Stage.unlockedStoreroom, "I've unlocked the storeroom!"],
    ])('has in its journal at %i what tip.it copied out of it: %s', (stage, line) => {
        expect(pageOf(playerAt(stage)).replace(/ +/g, ' ')).toContain(line);
    });

    it('has a page for every stage', () => {
        for (const stage of [...Object.values(Stage), 'complete' as const]) {
            expect(pageOf(playerAt(stage)).length).toBeGreaterThan(20);
        }
    });

    it('has its guards see their own tile and two on, and one at a corner they have yet to turn', () => {
        const guard = 'rs:guard:1142';
        const clocks = Array.from({ length: roundOf(guard) }, (_, clock) => clock);
        const corners = clocks.filter(clock => seenFrom(guard, clock).length === 2);
        expect(corners).toHaveLength(4);
        for (const each of ROUND_GUARDS) {
            for (let clock = 0; clock < roundOf(each); clock++) {
                const [own, ahead] = seenFrom(each, clock);
                expect(own).toEqual(onRound(each, clock));
                expect(ahead).not.toEqual(onRound(each, clock + roundOf(each) - 1));
            }
        }
    });
});
