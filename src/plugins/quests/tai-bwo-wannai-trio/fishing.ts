import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { setSpotRule } from '@plugins/skills/fishing/spot-rules';
import { BAITED_VESSEL, Stage, VESSEL, isApprentice, isDone, stageOf } from './stages';

/**
 * Who may fish where: tbwt.rs2 of Lost City 289's fishing, and its quest_tbwt.rs2. Karambwan only by whoever Lubufu has taught; by his own hut he
 * minds until then, and again once he has been betrayed.
 */
const KARAMBWANJI_SPOTS = ['rs:fishing_spot:1174', 'rs:fishing_spot:1175'];
const KARAMBWAN_SPOTS = ['rs:fishing_spot:1176', 'rs:fishing_spot:1177'];
const LUBUFUS_SPOT = 'rs:fishing_spot:1178';
const LUBUFU = 'rs:lubufu';
const MINDS_WITHIN = 20;

const box = (player: Player, line: string): false => {
    void dialogue([player], [text => line]);
    return false;
};

const mayFishKarambwan = (player: Player): boolean => {
    if (!isApprentice(player)) {
        return box(player, `You don't even know how to use the vessel!`);
    }
    if (player.inventory.has(VESSEL) && !player.inventory.has(BAITED_VESSEL)) {
        return box(player, `You need to load your vessel with a karambwanji to fish here.`);
    }
    return true;
};

const lubufuMinds = (player: Player, line: string): false => {
    const lubufu = npcNear(player, LUBUFU, MINDS_WITHIN);
    if (lubufu) {
        void dialogue([player, { npc: lubufu, key: 'lubufu' }], [lubufu => [Mood.angry, line]]);
    }
    return false;
};

// UNVERIFIED (MF-20): that the quest is needed is the OSRS wiki's; what one without it is told is not known, so nothing is said
KARAMBWANJI_SPOTS.forEach(spot => setSpotRule(spot, player => stageOf(player) >= Stage.started));
KARAMBWAN_SPOTS.forEach(spot => setSpotRule(spot, mayFishKarambwan));
setSpotRule(LUBUFUS_SPOT, player => {
    if (isDone(player)) {
        return lubufuMinds(
            player,
            `You deceived me you confoundering dolt! Because of you, my entire business is ruined! Don't you dare touch my fishing spot!`,
        );
    }
    return isApprentice(player) ? mayFishKarambwan(player) : lubufuMinds(player, `Keep off my fishing spot, whippersnapper!`);
});
