import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useRangeInput } from "./useRangeInput";

function Slider({ actual, onCommit }: { actual: number; onCommit: (value: number) => void }) {
  const range = useRangeInput(actual, onCommit);
  return <input type="range" aria-label="slider" min={0} max={100} value={range.value} {...range.inputProps} />;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useRangeInput", () => {
  it("combines quick keyboard changes into one command", () => {
    const onCommit = vi.fn();
    render(<Slider actual={10} onCommit={onCommit} />);
    const slider = screen.getByLabelText<HTMLInputElement>("slider");

    fireEvent.change(slider, { target: { value: "11" } });
    fireEvent.change(slider, { target: { value: "12" } });
    fireEvent.change(slider, { target: { value: "13" } });
    expect(onCommit).not.toHaveBeenCalled();
    expect(slider.value).toBe("13");

    act(() => vi.advanceTimersByTime(400));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(13);
  });

  it("sends a drag only when the pointer is released", () => {
    const onCommit = vi.fn();
    render(<Slider actual={10} onCommit={onCommit} />);
    const slider = screen.getByLabelText<HTMLInputElement>("slider");

    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: "40" } });
    fireEvent.change(slider, { target: { value: "60" } });
    act(() => vi.advanceTimersByTime(1000));
    expect(onCommit).not.toHaveBeenCalled();

    fireEvent.pointerUp(slider);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(60);
  });

  it("keeps showing the chosen value briefly, then follows the real one", () => {
    const { rerender } = render(<Slider actual={10} onCommit={() => {}} />);
    const slider = screen.getByLabelText<HTMLInputElement>("slider");

    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: "80" } });
    fireEvent.pointerUp(slider);

    // Spotify hasn't caught up yet: still 80, not the old 10
    rerender(<Slider actual={10} onCommit={() => {}} />);
    expect(slider.value).toBe("80");

    act(() => vi.advanceTimersByTime(800));
    rerender(<Slider actual={79} onCommit={() => {}} />);
    expect(slider.value).toBe("79");
  });
});
