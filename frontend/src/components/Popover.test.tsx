import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it } from "vitest";

import { Popover } from "./Popover";

function Picker() {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={anchor} onClick={() => setOpen((value) => !value)}>
        Devices
      </button>
      <button>After</button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={anchor} label="Play on">
        <button>Phone</button>
        <button disabled>Desk</button>
        <button onClick={() => setOpen(false)}>Speaker</button>
      </Popover>
    </>
  );
}

/** The panel takes focus on the next animation frame. */
async function nextFrame() {
  await act(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));
}

describe("Popover keyboard use", () => {
  it("moves focus into the panel, keeps Tab inside, and gives it back on Escape", async () => {
    render(<Picker />);
    const devices = screen.getByText("Devices");

    devices.focus();
    fireEvent.click(devices);
    await nextFrame();
    expect(document.activeElement).toBe(screen.getByText("Phone"));

    // Tab skips the disabled item and wraps around instead of leaving
    screen.getByText("Speaker").focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByText("Phone"));
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByText("Speaker"));

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(devices);
  });

  it("returns focus to the button after choosing an item", async () => {
    render(<Picker />);
    fireEvent.click(screen.getByText("Devices"));
    await nextFrame();

    fireEvent.click(screen.getByText("Speaker"));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByText("Devices"));
  });

  it("doesn't take focus back after a click elsewhere", async () => {
    render(<Picker />);
    fireEvent.click(screen.getByText("Devices"));
    await nextFrame();

    const after = screen.getByText("After");
    fireEvent.mouseDown(after);
    after.focus();
    await nextFrame();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(after);
  });
});
