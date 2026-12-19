// The ranked bots. Each one is a lasting opponent with a fixed skill and its own row in
// the bots table, so its rating goes up and down with its results against people.
// Added to the table at startup (db/botRepository.syncBots). Once a bot is in there only
// its skill follows this file; its rating is its own.
//
// rating: where it starts, measured by racing its skill against skill 0.5 (= 800, where
// people start) thousands of times: 0.2 = 575, 0.3 = 637, 0.4 = 712, 0.6 = 898,
// 0.7 = 986, 0.9 = 1245, 1 = 1433.
export const ROSTER = [
    { name : "Haunted Microwave",     skill : 0.2,  rating : 575 },
    { name : "Low-Battery Larry",     skill : 0.25, rating : 606 },
    { name : "Grandma's Printer",     skill : 0.3,  rating : 637 },
    { name : "Dial-Up Dave",          skill : 0.35, rating : 675 },
    { name : "Buffering Bernard",     skill : 0.4,  rating : 712 },
    { name : "Tin Can Tim",           skill : 0.43, rating : 738 },
    { name : "Smart Fridge",          skill : 0.46, rating : 765 },
    { name : "Toaster With Opinions", skill : 0.48, rating : 782 },
    { name : "Spellcheck Steve",      skill : 0.5,  rating : 800 },
    { name : "Glitchy Gertrude",      skill : 0.52, rating : 820 },
    { name : "Botty McBotface",       skill : 0.54, rating : 839 },
    { name : "Sir Beeps-a-Lot",       skill : 0.57, rating : 869 },
    { name : "Ctrl+Alt+Defeat",       skill : 0.6,  rating : 898 },
    { name : "Calculator in a Hat",   skill : 0.65, rating : 942 },
    { name : "Captain Autocorrect",   skill : 0.7,  rating : 986 },
    { name : "The Word Processor",    skill : 0.75, rating : 1051 },
    { name : "Robo-Nerd 5000",        skill : 0.8,  rating : 1116 },
    { name : "Guessatron 3000",       skill : 0.9,  rating : 1245 },
    { name : "Lexi-Con 9000",         skill : 0.95, rating : 1339 },
    { name : "Unit 5-LETTR",          skill : 1,    rating : 1433 },
];

const CHOICE = 5;

// The bot for a player with this rating: a random one of the closest few, so it's an even
// game but not the same opponent every time. Bots already in a game are skipped while
// there are others. bots: [{ id, rating, ... }]. Returns undefined only if there are none.
export function pickBot(bots, rating, busyIds = new Set(), random = Math.random){
    const free = bots.filter(b => !busyIds.has(b.id));
    const closest = (free.length ? free : [...bots])
        .sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating))
        .slice(0, CHOICE);
    return closest[Math.floor(random() * closest.length)];
}
