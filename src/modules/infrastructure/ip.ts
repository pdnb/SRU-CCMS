/** IPv4/IPv6 parsing for IPAM. Pure; the database enforces the same containment. */
import { isIP } from "node:net";

export interface Cidr {
  family: 4 | 6;
  /** Normalised `address/prefix`. */
  text: string;
  prefix: number;
  base: bigint;
}

const BITS = { 4: 32, 6: 128 } as const;

export function parseIpAddress(value: string): string | null {
  const text = value.trim().toLowerCase();
  // `isIP` accepts zone ids (fe80::1%eth0), which PostgreSQL inet does not.
  return isIP(text) !== 0 && !text.includes("%") ? text : null;
}

function ipv4ToBigInt(address: string): bigint {
  return address.split(".").reduce((total, part) => (total << 8n) | BigInt(part), 0n);
}

function ipv6ToBigInt(address: string): bigint {
  // A trailing dotted quad (::ffff:10.0.0.1) counts as two groups.
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(address)?.[1];
  let text = address;
  if (dotted) {
    const value = ipv4ToBigInt(dotted);
    text =
      address.slice(0, -dotted.length) +
      `${(value >> 16n).toString(16)}:${(value & 0xffffn).toString(16)}`;
  }

  const [head = "", tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : 8 - left.length - right.length;

  return [...left, ...Array<string>(zeros).fill("0"), ...right].reduce(
    (total, group) => (total << 16n) | BigInt(`0x${group}`),
    0n,
  );
}

function toBigInt(address: string, family: 4 | 6): bigint {
  return family === 4 ? ipv4ToBigInt(address) : ipv6ToBigInt(address);
}

const hostMask = (family: 4 | 6, prefix: number): bigint =>
  (1n << BigInt(BITS[family] - prefix)) - 1n;

/** Returns null unless the text is a network address (no host bits set). */
export function parseCidr(value: string): Cidr | null {
  const parts = value.trim().split("/");
  if (parts.length !== 2) return null;

  const address = parseIpAddress(parts[0]!);
  if (!address || !/^\d{1,3}$/.test(parts[1]!)) return null;

  const family = isIP(address) as 4 | 6;
  const prefix = Number(parts[1]);
  if (prefix > BITS[family]) return null;

  const base = toBigInt(address, family);
  if ((base & hostMask(family, prefix)) !== 0n) return null;

  return { family, text: `${address}/${prefix}`, prefix, base };
}

/** `address` must already have passed `parseIpAddress`. */
export function addressProblem(network: Cidr, address: string): "OUTSIDE" | "RESERVED" | null {
  if (isIP(address) !== network.family) return "OUTSIDE";

  const mask = hostMask(network.family, network.prefix);
  const value = toBigInt(address, network.family);
  if ((value & ~mask) !== network.base) return "OUTSIDE";

  // IPv4 network and broadcast addresses; /31 and /32 have neither.
  if (network.family === 4 && network.prefix <= 30) {
    const host = value & mask;
    if (host === 0n || host === mask) return "RESERVED";
  }

  return null;
}
