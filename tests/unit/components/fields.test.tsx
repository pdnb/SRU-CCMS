// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { ActionForm } from "@/components/common/ActionForm";
import {
  CheckField,
  RadioField,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/common/fields";
import type { ActionState } from "@/modules/identity/action-state";
import { choose, renderApp } from "../helpers/render";

const COLORS = [
  { value: "r", label: "แดง" },
  { value: "g", label: "เขียว" },
];

function setup(children: ReactNode, result: ActionState = { status: "idle" }, reset = false) {
  const action = vi.fn(async (_prev: ActionState, _data: FormData) => result);
  renderApp(
    <ActionForm action={action} submitLabel="บันทึก" resetOnSuccess={reset}>
      {children}
    </ActionForm>,
  );
  return action;
}

const submit = () => userEvent.click(screen.getByRole("button", { name: "บันทึก" }));

async function posted(action: ReturnType<typeof setup>) {
  await submit();
  await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
  return [...action.mock.calls[0]![1].entries()];
}

describe("shared form fields", () => {
  it("posts defaults exactly as the native controls did", async () => {
    const action = setup(
      <>
        <TextField id="f-title" name="title" label="ชื่อ" defaultValue="เดิม" />
        <TextField id="f-count" name="count" label="จำนวน" type="number" defaultValue={3} />
        <TextField id="f-due" name="due" label="กำหนด" type="date" defaultValue="2026-12-24" />
        <TextField
          id="f-at"
          name="at"
          label="เวลา"
          type="datetime-local"
          defaultValue="2026-12-24T08:30"
        />
        <TextAreaField id="f-note" name="note" label="หมายเหตุ" defaultValue="บันทึก" />
        <SelectField id="f-color" name="color" label="สี" options={COLORS} defaultValue="g" />
        <RadioField id="f-way" name="way" label="วิธี" options={COLORS} defaultValue="r" />
        <CheckField name="active" value="true" label="ใช้งาน" defaultChecked />
        <CheckField name="agreed" label="ยอมรับ" defaultChecked />
        <CheckField name="off" label="ปิด" />
      </>,
    );

    expect(await posted(action)).toEqual([
      ["title", "เดิม"],
      ["count", "3"],
      ["due", "2026-12-24"],
      ["at", "2026-12-24T08:30"],
      ["note", "บันทึก"],
      ["color", "g"],
      ["way", "r"],
      ["active", "true"],
      ["agreed", "on"],
    ]);
  });

  it("posts untouched optional fields as empty text, not as missing", async () => {
    const action = setup(
      <>
        <TextField id="e-title" name="title" label="ชื่อ" />
        <TextField id="e-count" name="count" label="จำนวน" type="number" />
        <TextField id="e-due" name="due" label="กำหนด" type="date" />
        <SelectField id="e-color" name="color" label="สี" options={COLORS} emptyLabel="ไม่ระบุ" />
        <SelectField id="e-first" name="first" label="สีแรก" options={COLORS} />
      </>,
    );

    expect(await posted(action)).toEqual([
      ["title", ""],
      ["count", ""],
      ["due", ""],
      ["color", ""],
      ["first", "r"],
    ]);
  });

  it("posts what the user picks and types", async () => {
    const action = setup(
      <>
        <TextField id="p-count" name="count" label="จำนวน" type="number" />
        <TextField id="p-due" name="due" label="กำหนด" type="date" />
        <SelectField id="p-color" name="color" label="สี" options={COLORS} emptyLabel="ไม่ระบุ" />
        <RadioField id="p-way" name="way" label="วิธี" options={COLORS} required />
      </>,
    );
    await userEvent.type(screen.getByLabelText("จำนวน"), "12");
    await userEvent.type(screen.getByLabelText("กำหนด"), "24/12/2569{Enter}");
    await choose("สี", "เขียว");
    await userEvent.click(screen.getByRole("radio", { name: "แดง" }));

    expect(await posted(action)).toEqual([
      ["count", "12"],
      ["due", "2026-12-24"],
      ["color", "g"],
      ["way", "r"],
    ]);
  });

  it.each([
    ["date", "24/12/2569", "2026-12-24"],
    ["datetime-local", "24/12/2569 08:30", "2026-12-24T08:30"],
  ])("takes a typed %s on Enter without sending the form", async (type, typed, stored) => {
    const action = setup(<TextField id="f-due" name="due" label="กำหนด" type={type} />);
    await userEvent.type(screen.getByLabelText("กำหนด"), `${typed}{Enter}`);

    await waitFor(() =>
      expect(document.querySelector('input[type="hidden"][name="due"]')).toHaveValue(stored),
    );
    expect(action).not.toHaveBeenCalled();
    expect(await posted(action)).toEqual([["due", stored]]);
  });

  it("does not send a form with an empty required field", async () => {
    const action = setup(
      <>
        <TextField id="r-title" name="title" label="ชื่อ" required />
        <SelectField
          id="r-color"
          name="color"
          label="สี"
          options={COLORS}
          emptyLabel="เลือกสี"
          required
        />
        <TextField id="r-due" name="due" label="กำหนด" type="date" required />
        <RadioField id="r-way" name="way" label="วิธี" options={COLORS} required />
      </>,
    );
    await submit();

    await waitFor(() =>
      expect(document.querySelectorAll(".ant-form-item-explain-error")).toHaveLength(4),
    );
    expect(action).not.toHaveBeenCalled();
  });

  it("explains a number outside its range instead of changing it", async () => {
    const action = setup(
      <TextField id="n" name="progress" label="ความคืบหน้า" type="number" min={0} max={100} />,
    );
    await userEvent.type(screen.getByLabelText("ความคืบหน้า"), "150");
    await submit();

    expect(await screen.findByText("ต้องไม่เกิน 100")).toBeInTheDocument();
    expect(screen.getByLabelText("ความคืบหน้า")).toHaveValue("150");
    expect(action).not.toHaveBeenCalled();
  });

  it("returns every kind of field to its default after a success", async () => {
    const action = setup(
      <>
        <TextField id="c-title" name="title" label="ชื่อ" />
        <TextField id="c-secret" name="secret" label="รหัสผ่าน" type="password" />
        <SelectField id="c-color" name="color" label="สี" options={COLORS} emptyLabel="ไม่ระบุ" />
        <CheckField name="active" label="ใช้งาน" />
      </>,
      { status: "success", message: "สำเร็จ" },
      true,
    );
    await userEvent.type(screen.getByLabelText("ชื่อ"), "ก");
    await userEvent.type(screen.getByLabelText("รหัสผ่าน"), "ข");
    await choose("สี", "แดง");
    await userEvent.click(screen.getByRole("checkbox", { name: "ใช้งาน" }));
    await submit();
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));

    await waitFor(() => expect(screen.getByLabelText("ชื่อ")).toHaveValue(""));
    expect(screen.getByLabelText("รหัสผ่าน")).toHaveValue("");
    expect(document.querySelector('input[name="color"]')).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: "ใช้งาน" })).not.toBeChecked();
  });
});
