// @vitest-environment jsdom
import React, { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Modal, ToastProvider, useToast } from "@/components/ui";

// jsdom does not implement pointer capture used by Sonner.
HTMLElement.prototype.setPointerCapture = () => {};
HTMLElement.prototype.releasePointerCapture = () => {};
afterEach(cleanup);

function ModalExample() {
  const [open, setOpen] = useState(false);
  return <><button onClick={() => setOpen(true)}>باز کردن</button><Modal open={open} onClose={() => setOpen(false)} title="ویرایش"><input aria-label="نام" /></Modal></>;
}

function ToastExample() {
  const toast = useToast();
  return <button onClick={() => toast("ذخیره شد", "success")}>ذخیره</button>;
}

describe("shared UI", () => {
  it("names the dialog, traps focus and returns focus on Escape", async () => {
    const user = userEvent.setup();
    render(<ModalExample />);
    const trigger = screen.getByRole("button", { name: "باز کردن" });
    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "ویرایش" })).toBeTruthy();
    expect(document.activeElement?.closest('[role="dialog"]')).toBeTruthy();
    await user.tab();
    await user.tab();
    expect(document.activeElement?.closest('[role="dialog"]')).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("shows a dismissible toast through the existing hook", async () => {
    const user = userEvent.setup();
    render(<ToastProvider><ToastExample /></ToastProvider>);
    await user.click(screen.getByRole("button", { name: "ذخیره" }));
    expect(await screen.findByText("ذخیره شد")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "بستن اعلان" }));
    await waitFor(() => expect(screen.queryByText("ذخیره شد")).toBeNull());
  });
});
