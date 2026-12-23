// The ranked bots. Each one is a lasting opponent with a fixed skill and its own row in
// the bots table, so its rating goes up and down with its results against people.
// Added to the table at startup (db/botRepository.syncBots). Once a bot is in there only
// its skill follows this file; its rating is its own. A bot taken off this list is retired:
// it keeps its row and history, but plays no more and leaves the leaderboard.
//
// rating: where it starts, measured by racing its skill against skill 0.5 (= 800, where
// people start) thousands of times: 0.2 = 575, 0.3 = 637, 0.4 = 712, 0.6 = 898,
// 0.7 = 986, 0.9 = 1245, 1 = 1433.
export const ROSTER = [
    { name : "Grandma's Printer",     skill : 0.3,  rating : 637 },
    { name : "Spellcheck Steve",      skill : 0.5,  rating : 800 },
    { name : "Captain Autocorrect",   skill : 0.7,  rating : 986 },
    { name : "Guessatron 3000",       skill : 0.9,  rating : 1245 },
    { name : "Unit 5-LETTR",          skill : 1,    rating : 1433 },
];

const CHOICE = 2;

// The bot for a player with this rating: a random one of the closest two, so it's a fairly even
// game but not the same opponent every time. Bots already in a game are skipped while
// there are others. bots: [{ id, rating, ... }]. Returns undefined only if there are none.
export function pickBot(bots, rating, busyIds = new Set(), random = Math.random){
    const free = bots.filter(b => !busyIds.has(b.id));
    const closest = (free.length ? free : [...bots])
        .sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating))
        .slice(0, CHOICE);
    return closest[Math.floor(random() * closest.length)];
}
