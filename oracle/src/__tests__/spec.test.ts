import { describe, it, expect } from "vitest";
import {
  computeSpecHash,
  computeDeliverableHash,
  buildSubmissionMessage,
  verifySubmissionSignature,
  isEmptySpecHash,
} from "../spec";
import { Keypair } from "@solana/web3.js";
import nacl from "tweetnacl";
import bs58 from "bs58";

// Fixed vector — guards against accidental encoding drift. The same vector
// MUST hold in lib/sdk (computeSpecHash); if this value changes, the SDK
// and oracle disagree and every submission fails spec verification.
const SPEC_HASH_HEX =
  "82162c8d128a7c9001884d61e3aa2ea3a6fb8e1eb677bb3b7187b8a42f8217cf";

describe("computeSpecHash", () => {
  it("matches the fixed canonical vector", () => {
    const hash = computeSpecHash("Build something", ["Responsive"]);
    expect(Buffer.from(hash).toString("hex")).toBe(SPEC_HASH_HEX);
  });

  it("is deterministic", () => {
    expect(
      Buffer.from(computeSpecHash("desc", ["a", "b"])).toString("hex"),
    ).toBe(Buffer.from(computeSpecHash("desc", ["a", "b"])).toString("hex"));
  });

  it("changes when description, criteria, order, or count change", () => {
    const base = computeSpecHash("desc", ["a", "b"]);
    expect(computeSpecHash("desc!", ["a", "b"])).not.toEqual(base);
    expect(computeSpecHash("desc", ["a", "b", "c"])).not.toEqual(base);
    expect(computeSpecHash("desc", ["b", "a"])).not.toEqual(base);
    expect(computeSpecHash("desc", ["a"])).not.toEqual(base);
  });

  it("is unambiguous under length-prefix encoding", () => {
    // Without length prefixes, "ab"+"c" could collide with "a"+"bc".
    expect(computeSpecHash("ab", ["c"])).not.toEqual(
      computeSpecHash("a", ["bc"]),
    );
  });
});

describe("submission signature", () => {
  const keypair = Keypair.generate();
  const jobId = "job-1";
  const deliverable = "https://example.com";
  const deliverableType = "url";
  const message = buildSubmissionMessage({
    jobId,
    deliverableType,
    deliverable,
  });

  function sign(msg: string, kp = keypair): string {
    return bs58.encode(
      nacl.sign.detached(Buffer.from(msg, "utf8"), kp.secretKey),
    );
  }

  it("verifies a correct signature", () => {
    expect(
      verifySubmissionSignature({
        message,
        signatureBase58: sign(message),
        freelancer: keypair.publicKey,
      }),
    ).toBe(true);
  });

  it("rejects a signature from a different key", () => {
    expect(
      verifySubmissionSignature({
        message,
        signatureBase58: sign(message, Keypair.generate()),
        freelancer: keypair.publicKey,
      }),
    ).toBe(false);
  });

  it("rejects a signature over different content", () => {
    const other = buildSubmissionMessage({
      jobId,
      deliverableType,
      deliverable: "https://evil.com",
    });
    expect(
      verifySubmissionSignature({
        message: other,
        signatureBase58: sign(message), // signed `message`, verified against `other`
        freelancer: keypair.publicKey,
      }),
    ).toBe(false);
  });

  it("rejects malformed signatures without throwing", () => {
    expect(
      verifySubmissionSignature({
        message,
        signatureBase58: "not-base58!!!",
        freelancer: keypair.publicKey,
      }),
    ).toBe(false);
    expect(
      verifySubmissionSignature({
        message,
        signatureBase58: bs58.encode(new Uint8Array(10)),
        freelancer: keypair.publicKey,
      }),
    ).toBe(false);
  });
});

describe("misc", () => {
  it("computeDeliverableHash is sha256 hex", () => {
    // sha256("") = e3b0c442…b855
    expect(computeDeliverableHash("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("isEmptySpecHash detects the zero sentinel", () => {
    expect(isEmptySpecHash(new Uint8Array(32))).toBe(true);
    expect(isEmptySpecHash(computeSpecHash("x", ["y"]))).toBe(false);
    expect(isEmptySpecHash(new Uint8Array(31))).toBe(false);
  });
});
