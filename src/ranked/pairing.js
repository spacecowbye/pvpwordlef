// Who plays whom in the ranked queue.
//
// Each waiting player accepts opponents within a rating window that starts at
// +-100 and widens by 50 every 10 s they wait, so nobody waits forever on a
// quiet night. Two players can be paired when their gap fits the wider of their
// two windows. The longest waiter picks first and takes the closest rating.

export const BASE_WINDOW = 100;
export const WINDOW_STEP = 50;
export const WINDOW_STEP_MS = 10_000;

export const ratingWindow = (joinedAt, now) =>
    BASE_WINDOW + WINDOW_STEP * Math.floor(Math.max(0, now - joinedAt) / WINDOW_STEP_MS);

// entries: [{ account_id, rating, joinedAt, ... }]. Returns [[a, b], ...].
export function pairByRating(entries, now){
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
            const allowed = Math.max(ratingWindow(player.joinedAt, now), ratingWindow(other.joinedAt, now));
            if(gap <= allowed && gap < bestGap){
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
