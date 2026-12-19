/**
 * Represents an anonymous Player who hasn't found a match.
 */
export class AnonymousPlayer {
    
    /**
     * Creates an instance of AnonymousUser.
     * @constructor
     * @param {string} user_id
     * @param {string} username  random display name, e.g. "Discount Shakespeare"
     */

    // we don't need a socket object here, if we have a mapping of user_id to socket_object done in user service
    constructor(user_id, username) {
        this.connected = true;
        // Set while their duel socket is gone: the 20s forfeit timer
        this.abandonTimer = null;
        this.user_id = user_id // generate via crypto random uuid
        this.username = username;
        // ranked only (ranked/ratingService.createRankedPlayer): the account and its rating at queue time
        this.account_id = null;
        this.rating = null;
        this.bot_id = null; // ranked bots only: their row in the bots table (src/bot/botPlayer.js)
        this.attemptCount = 0;
        this.attempts = [];
    }
    destroy(){
    
    }
}


