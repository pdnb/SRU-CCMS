import { describe, expect, it } from "vitest";
import { addressProblem, parseCidr, parseIpAddress } from "@/modules/infrastructure/ip";

describe("parseCidr", () => {
  it.each(["10.0.0.0/8", "192.168.1.0/24", "192.168.1.128/25", "10.1.2.3/32", "2001:db8::/32"])(
    "accepts %s",
    (value) => {
      expect(parseCidr(value)).not.toBeNull();
    },
  );

  it.each([
    "192.168.1.1/24",
    "192.168.1.0",
    "192.168.1.0/33",
    "300.0.0.0/8",
    "2001:db8::1/32",
    "2001:db8::/129",
    "10.0.0.0/-1",
    "10.0.0.0/8/1",
    "",
  ])("rejects %s (not a network address)", (value) => {
    expect(parseCidr(value)).toBeNull();
  });
});

describe("parseIpAddress", () => {
  it("normalises surrounding space and letter case", () => {
    expect(parseIpAddress(" 2001:DB8::A ")).toBe("2001:db8::a");
  });

  it.each(["10.0.0.256", "10.0.0.1/24", "fe80::1%eth0", "host", ""])("rejects %s", (value) => {
    expect(parseIpAddress(value)).toBeNull();
  });
});

describe("addressProblem", () => {
  const net = parseCidr("192.168.1.0/24")!;

  it.each([
    ["192.168.1.1", null],
    ["192.168.1.254", null],
    ["192.168.2.1", "OUTSIDE"],
    ["192.168.1.0", "RESERVED"],
    ["192.168.1.255", "RESERVED"],
    ["2001:db8::1", "OUTSIDE"],
  ] as const)("%s in 192.168.1.0/24 → %s", (address, expected) => {
    expect(addressProblem(net, address)).toBe(expected);
  });

  it("allows both ends of a point-to-point /31", () => {
    const link = parseCidr("10.0.0.0/31")!;
    expect(addressProblem(link, "10.0.0.0")).toBeNull();
    expect(addressProblem(link, "10.0.0.1")).toBeNull();
  });

  it("checks IPv6 membership", () => {
    const v6 = parseCidr("2001:db8:1::/48")!;
    expect(addressProblem(v6, "2001:db8:1:ffff::1")).toBeNull();
    expect(addressProblem(v6, "2001:db8:2::1")).toBe("OUTSIDE");
  });
});
