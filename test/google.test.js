// Google ID token checks, with our own RSA key standing in for Google's
// (global fetch is stubbed to serve it as the certs endpoint).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const CLIENT_ID = "test-client.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_ID = CLIENT_ID;

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength : 2048 });
const otherKey = crypto.generateKeyPairSync("rsa", { modulusLength : 2048 }).privateKey;
const KID = "test-kid";

let verifyGoogleIdToken;
before(async () => {
    globalThis.fetch = async () => new Response(
        JSON.stringify({ keys : [{ ...publicKey.export({ format : "jwk" }), kid : KID, alg : "RS256", use : "sig" }] }),
        { headers : { "cache-control" : "public, max-age=3600" } });
    ({ verifyGoogleIdToken } = await import("../src/auth/google.js"));
});

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
function makeToken(overrides = {}, { key = privateKey, header = {} } = {}){
    const now = Math.floor(Date.now() / 1000);
    const claims = {
        iss : "https://accounts.google.com", aud : CLIENT_ID, sub : "1234567890",
        email : "Player@Gmail.com", email_verified : true, iat : now, exp : now + 3600,
        ...overrides,
    };
    const head = b64({ alg : "RS256", typ : "JWT", kid : KID, ...header });
    const body = b64(claims);
    const sig = crypto.sign("sha256", Buffer.from(`${head}.${body}`), key).toString("base64url");
    return `${head}.${body}.${sig}`;
}

test("accepts a good token and lowercases the email", async () => {
    assert.deepEqual(await verifyGoogleIdToken(makeToken()), { sub : "1234567890", email : "player@gmail.com" });
});

test("refuses a token signed by someone else", async () => {
    await assert.rejects(verifyGoogleIdToken(makeToken({}, { key : otherKey })), /Bad signature/);
});

test("refuses a token for another app", async () => {
    await assert.rejects(verifyGoogleIdToken(makeToken({ aud : "someone-else" })), /Wrong audience/);
});

test("refuses expired tokens, wrong issuers and unverified emails", async () => {
    const past = Math.floor(Date.now() / 1000) - 7200;
    await assert.rejects(verifyGoogleIdToken(makeToken({ exp : past })), /Expired/);
    await assert.rejects(verifyGoogleIdToken(makeToken({ iss : "evil.example" })), /Wrong issuer/);
    await assert.rejects(verifyGoogleIdToken(makeToken({ email_verified : false })), /not verified/);
});

test("refuses alg none and garbage", async () => {
    await assert.rejects(verifyGoogleIdToken(makeToken({}, { header : { alg : "none" } })), /Unexpected alg/);
    await assert.rejects(verifyGoogleIdToken("not-a-token"), /Malformed/);
});
