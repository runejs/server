/** What an option is called that takes a player past or away from an object. Doors are not among them: they are walked through. */
export const isWay = (option: string, name = ''): boolean =>
    (/^chop/.test(option) && /vine/i.test(name)) ||
    // Draynor Manor's: some bookcase is a door
    (option === 'search' && name === 'Bookcase') ||
    /^(climb|go|walk|jump|swing|squeeze|crawl|step|pass|cross|enter|exit|leave|board|ascend|descend|slide|balance|dive|push|pull|operate|use-(ladder|stairs|lift|lever)|teleport|travel|sail)\b/.test(
        option,
    );
/** A door, or a web, which a knife cuts. */
export const isDoor = (option: string): boolean => /^(open|pay-toll.*|slash)$/.test(option);
/** Things that open and lead nowhere: a player who opens a chest is no further than before. */
const FURNITURE =
    /drawer|wardrobe|chest|cupboard|coffin|crate|box|curtain|sarcophag|barrel|sack|compost bin|casket|cabinet|safe|book|display case/i;
export const isFurniture = (name: string): boolean => FURNITURE.test(name);
/** What an NPC's option is called that takes a player somewhere. */
export const isPassage = (option: string): boolean =>
    /^(travel|pay|pay-fare|take-boat|board|sail|teleport|transport|ferry|follow|go-|return)/.test(option);
