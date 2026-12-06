import { base58ToBytes, verifyDetached } from "@decentnetwork/peer";

let input = "";
for await (const chunk of process.stdin) input += chunk;

try {
  const { userid, origin, nonce, signature } = JSON.parse(input);
  const bytes = Uint8Array.from(signature.match(/.{2}/g).map((byte) => Number.parseInt(byte, 16)));
  const message = new TextEncoder().encode(`decent-auth\n${origin}\n${nonce}`);
  const ok = verifyDetached(base58ToBytes(userid), message, bytes);
  process.stdout.write(JSON.stringify({ ok: Boolean(ok) }));
  process.exitCode = ok ? 0 : 1;
} catch {
  process.stdout.write(JSON.stringify({ ok: false }));
  process.exitCode = 1;
}
