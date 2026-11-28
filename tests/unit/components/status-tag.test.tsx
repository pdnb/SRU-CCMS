// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusTag } from "@/components/common/StatusTag";

describe("StatusTag", () => {
  it("renders the healthy label", () => {
    render(<StatusTag status="ok" />);

    expect(screen.getByText("ปกติ")).toBeInTheDocument();
  });

  it("renders the degraded label", () => {
    render(<StatusTag status="degraded" />);

    expect(screen.getByText("ทำงานบางส่วน")).toBeInTheDocument();
  });

  it("renders the failure label", () => {
    render(<StatusTag status="fail" />);

    expect(screen.getByText("ขัดข้อง")).toBeInTheDocument();
  });
});
