// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { JalaliDatePicker } from "@/components/ui/JalaliDatePicker";

afterEach(cleanup);

function renderPicker(initial: string, onChange = vi.fn()) {
  const view = render(<JalaliDatePicker label="تاریخ ویزیت" value={initial} onChange={onChange} />);
  return { onChange, view };
}

describe("JalaliDatePicker", () => {
  it("shows the Persian date instead of a Gregorian browser input", () => {
    const { view } = renderPicker("2026-12-04");
    expect(screen.getByText("۱۳ آذر ۱۴۰۵")).toBeTruthy();
    // no native date input anywhere — that is what leaked the Gregorian calendar
    expect(view.container.querySelector('input[type="date"]')).toBeNull();
    expect(view.container.querySelector('input[type="hidden"]')).toBeNull();
  });

  it("opens a Saturday-first Jalali calendar and picks a day as an ISO key", async () => {
    const { onChange, view } = renderPicker("2026-12-04");
    await userEvent.click(screen.getByRole("button", { name: /۱۳ آذر ۱۴۰۵/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("آذر ۱۴۰۵")).toBeTruthy();
    const headers = dialog.querySelectorAll("div.grid-cols-7 span");
    expect(headers[0].textContent).toBe("ش");
    expect(headers[6].textContent).toBe("ج");
    // the selected day is announced in Persian
    const selected = within(dialog).getByRole("button", { name: "جمعه ۱۳ آذر ۱۴۰۵" });
    expect(selected.getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(within(dialog).getByRole("button", { name: "شنبه ۱۴ آذر ۱۴۰۵" }));
    expect(onChange).toHaveBeenCalledWith("2026-12-05");
    expect(view.container.querySelector('input[type="date"]')).toBeNull();
  });

  it("moves between Jalali months and never renders Gregorian month names", async () => {
    const { onChange } = renderPicker("2026-12-04");
    await userEvent.click(screen.getByRole("button", { name: /۱۳ آذر ۱۴۰۵/ }));
    await userEvent.click(screen.getByRole("button", { name: "ماه بعد" }));
    expect(screen.getByText("دی ۱۴۰۵")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "ماه قبل" }));
    await userEvent.click(screen.getByRole("button", { name: "ماه قبل" }));
    expect(screen.getByText("آبان ۱۴۰۵")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/(January|February|December|November)/);
    // آبان ۱۴۰۵ grid: a padding cell from آذر is visible and still selectable
    const dialog = screen.getByRole("dialog");
    const firstOfAzar = within(dialog).getAllByRole("button", { name: /۱ آذر ۱۴۰۵$/ }).at(-1)!;
    await userEvent.click(firstOfAzar);
    expect(onChange).toHaveBeenCalledWith("2026-11-22");
  });

  it("accepts a typed Persian date and rejects an impossible one", async () => {
    const { onChange } = renderPicker("");
    expect(screen.getByText("انتخاب تاریخ")).toBeTruthy();

    // 30 Esfand 1405 does not exist (1405 is not a leap year) → nothing is emitted
    await userEvent.click(screen.getByRole("button", { name: /انتخاب تاریخ/ }));
    const typedInvalid = screen.getByLabelText("ورود دستی تاریخ شمسی");
    await userEvent.click(typedInvalid);
    await userEvent.type(typedInvalid, "1405/12/30{Enter}");
    expect(onChange).not.toHaveBeenCalled();

    // Persian digits are accepted and converted to the ISO business day
    await userEvent.click(screen.getByRole("button", { name: /انتخاب تاریخ/ }));
    const typedValid = screen.getByLabelText("ورود دستی تاریخ شمسی");
    await userEvent.click(typedValid);
    await userEvent.type(typedValid, "۱۴۰۵/۰۹/۱۳{Enter}");
    expect(onChange).toHaveBeenCalledWith("2026-12-04");
  });

  it("supports presets, business hours and clearing", async () => {
    const onChange = vi.fn();
    render(<JalaliDatePicker label="زمان" withTime value="2026-12-04T10:30" onChange={onChange} />);
    expect(screen.getByText("۱۳ آذر ۱۴۰۵ · ۱۰:۳۰")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /۱۳ آذر ۱۴۰۵/ }));
    await userEvent.click(screen.getByRole("button", { name: "۱۶:۰۰" }));
    expect(onChange).toHaveBeenCalledWith("2026-12-04T16:00");
    onChange.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "فردا" }));
    expect(String(onChange.mock.calls[0]?.[0])).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    await userEvent.click(screen.getByRole("button", { name: "پاک‌کردن تاریخ" }));
    expect(onChange).toHaveBeenCalledWith("");
  });
});
