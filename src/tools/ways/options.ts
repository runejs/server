/** What an option is called that takes a player past or away from an object. Doors are not among them: they are walked through. */
export const isWay = (option: string, name = ''): boolean =>
    (/^chop/.test(option) && /vine/i.test(name)) ||
    // Draynor Manor's: some bookcase is a door
    (option === 'search' && name === 'Bookcase') ||
    // Under Taverley a wall is one (Scorpion Catcher)
    (option === 'search' && name === 'Old wall') ||
    /^(climb|go|walk|jump|swing|squeeze|crawl|step|pass|cross|enter|exit|leave|board|ascend|descend|slide|balance|dive|push|pull|operate|use-(ladder|stairs|lift|lever)|teleport|travel|sail)\b/.test(
        option,
    );
/** A door, or a web. */
export const isDoor = (option: string): boolean => /^(open|pay-toll.*|slash|pick-lock)$/.test(option);
/**
 * What takes its time and some luck, and a check may have neither: a web is cut with a knife, a lock is picked. Where that
 * answers, the way is taken to be open.
 */
export const isWorkedOpen = (option: string): boolean => option === 'slash' || option === 'pick-lock';
/** Things that open and lead nowhere: a player who opens a chest is no further than before. */
const FURNITURE =
    /drawer|wardrobe|chest|cupboard|coffin|crate|box|curtain|sarcophag|barrel|sack|compost bin|casket|cabinet|safe|book|display case/i;
export const isFurniture = (name: string): boolean => FURNITURE.test(name);
/** What an NPC's option is called that takes a player somewhere. */
export const isPassage = (option: string): boolean =>
    /^(travel|pay|pay-fare|take-boat|board|sail|teleport|transport|ferry|follow|go-|return)/.test(option);
