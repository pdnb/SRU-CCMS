// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AttachmentUploadForm } from "@/modules/work-management/components/AttachmentUploadForm";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const respond = (status: number, body: unknown) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));

const choose = async (file: File) => {
  render(<AttachmentUploadForm taskId="task-1" kinds={["EVIDENCE", "GENERAL"]} />);
  await userEvent.upload(screen.getByLabelText("ไฟล์"), file);
  await userEvent.click(screen.getByRole("button", { name: /อัปโหลด/ }));
};

describe("AttachmentUploadForm", () => {
  afterEach(() => {
    refresh.mockClear();
  });

  it("posts the file and kind to the task and refreshes the page", async () => {
    const fetchSpy = respond(201, { id: "a1" });

    await choose(new File(["%PDF-1.7"], "รายงาน.pdf", { type: "application/pdf" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe("/api/tasks/task-1/attachments");
    expect(init?.method).toBe("POST");
    const body = init?.body as FormData;
    expect(body.get("kind")).toBe("EVIDENCE");
    expect((body.get("file") as File).name).toBe("รายงาน.pdf");
  });

  it("shows the server's reason when the upload is refused", async () => {
    respond(400, { error: { message: "ไม่รองรับไฟล์ประเภทนี้" } });

    await choose(new File(["x"], "a.pdf"));

    expect(await screen.findByText("ไม่รองรับไฟล์ประเภทนี้")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button")).toBeEnabled());
    expect(screen.getByRole("button")).toHaveAccessibleName("อัปโหลด");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("rejects an oversized file before sending it", async () => {
    const fetchSpy = respond(201, {});
    const huge = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.pdf");

    await choose(huge);

    expect(await screen.findByText("ไฟล์มีขนาดเกิน 10 MB")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
