// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BusinessTimeInput } from "@/components/ui/BusinessTimeInput";

afterEach(cleanup);

describe("BusinessTimeInput", () => {
  it("renders a Persian-digit 24-hour value and no native time input", () => {
    const { container } = render(<BusinessTimeInput label="ساعت مراجعه" value="14:30" onChange={() => {}} />);
    expect(screen.getByDisplayValue("۱۴:۳۰")).toBeTruthy();
    expect(container.querySelector('input[type="time"]')).toBeNull();
    expect(screen.getByRole("button", { name: "۱۲:۰۰" })).toBeTruthy();
  });

  it("accepts typed Latin or Persian digits without mid-typing corruption", async () => {
    const onChange = vi.fn();
    render(<BusinessTimeInput label="ساعت مراجعه" value="09:00" onChange={onChange} />);
    const input = screen.getByLabelText(/ساعت مراجعه/);
    await userEvent.clear(input);
    await userEvent.type(input, "11:30");
    expect(onChange).toHaveBeenLastCalledWith("11:30");
  });

  it("steps with the arrows and respects the business-hour bounds", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<BusinessTimeInput label="ساعت" value="21:00" onChange={onChange} min="06:00" max="22:00" />);
    await userEvent.click(screen.getByRole("button", { name: "یک ساعت بعد" }));
    expect(onChange).toHaveBeenLastCalledWith("22:00");
    onChange.mockClear();
    rerender(<BusinessTimeInput label="ساعت" value="22:00" onChange={onChange} min="06:00" max="22:00" />);
    await userEvent.click(screen.getByRole("button", { name: "یک ساعت بعد" }));
    expect(onChange).not.toHaveBeenCalled(); // 23:00 is outside the business window
    await userEvent.click(screen.getByRole("button", { name: "یک ساعت قبل" }));
    expect(onChange).toHaveBeenLastCalledWith("21:00");
  });
});
