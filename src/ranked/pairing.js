// Who plays whom in the ranked queue.
//
// A human opponent always beats a bot, so there is no rating limit: any two
// waiting players can be paired, however far apart. Rating only decides who
// plays whom when there is a choice. The longest waiter picks first and takes
// the closest rating. (A limit that widens over time doesn't work here: bots
// fill in after BOT_FILL_MS, before it would have widened.)

// entries: [{ account_id, rating, joinedAt, ... }]. Returns [[a, b], ...].
export function pairByRating(entries){
    const waiting = [...entries].sort((a, b) => a.joinedAt - b.joinedAt);
    const taken = new Set();
    const pairs = [];

    for(const player of waiting){
        if(taken.has(player)) continue;
        let best = null;
        let bestGap = Infinity;
        for(const other of waiting){
            if(other === player || taken.has(other)) continue;
            if(other.account_id === player.account_id) continue; // never yourself
            const gap = Math.abs(player.rating - other.rating);
            if(gap < bestGap){
                best = other;
                bestGap = gap;
            }
        }
        if(best){
            taken.add(player);
            taken.add(best);
            pairs.push([player, best]);
        }
    }
    return pairs;
}
