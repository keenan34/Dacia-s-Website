import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { AvatarCropModal } from "./AvatarCropModal";

beforeAll(() => {
  if (typeof window.PointerEvent === "undefined") {
    class MockPointerEvent extends MouseEvent {
      pointerId: number;
      constructor(type: string, params: PointerEventInit = {}) {
        super(type, params);
        this.pointerId = params.pointerId ?? 1;
      }
    }
    window.PointerEvent = MockPointerEvent as unknown as typeof PointerEvent;
  }
});

describe("AvatarCropModal", () => {
  it("handles rapid pointer drag and release without crashing", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <AvatarCropModal
        imageUrl="https://i.giphy.com/media/abc/giphy.gif"
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    const stage = screen.getByTestId("crop-stage");

    fireEvent(
      stage,
      new window.PointerEvent("pointerdown", {
        bubbles: true,
        clientX: 100,
        clientY: 100,
        pointerId: 1,
      }),
    );
    fireEvent(
      stage,
      new window.PointerEvent("pointermove", {
        bubbles: true,
        clientX: 140,
        clientY: 80,
        pointerId: 1,
      }),
    );
    fireEvent(
      stage,
      new window.PointerEvent("pointerup", {
        bubbles: true,
        clientX: 140,
        clientY: 80,
        pointerId: 1,
      }),
    );

    expect(screen.getByText("Crop square PFP")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Apply crop" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    const crop = onConfirm.mock.calls[0][0];
    expect(crop.x).toBeLessThan(50);
    expect(crop.y).toBeGreaterThan(50);
  });
});
