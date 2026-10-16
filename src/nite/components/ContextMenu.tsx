import { useEffect, useRef } from "react";
import * as C from "../canvas/controller";
import { useEditor } from "../store/editorStore";

const Item = ({
  label,
  shortcut,
  onClick,
  disabled,
}: {
  label: string;
  shortcut?: string;
  onClick: () => void;
  disabled?: boolean;
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="flex w-full items-center justify-between gap-6 px-3 py-[5px] text-left text-[11px] hover:bg-chrome-hover disabled:pointer-events-none disabled:opacity-40"
  >
    <span>{label}</span>
    {shortcut && <span className="text-muted-foreground">{shortcut}</span>}
  </button>
);

export function ContextMenu({ x, y, onClose }: { x: number; y: number; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const hasSel = C.activeObjects().length > 0;
  const { undo, redo } = useEditor.getState();

  useEffect(() => {
    const close = () => onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("blur", close);
    };
  }, [onClose]);

  const run = (fn: () => void | Promise<void>) => () => {
    void fn();
    onClose();
  };

  return (
    <div
      ref={ref}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed z-50 w-[210px] rounded-[4px] border border-chrome-border bg-panel py-1 shadow-lg"
      style={{ left: x, top: y }}
    >
      <Item label="Cut" shortcut="Ctrl+X" disabled={!hasSel} onClick={run(C.cutSelection)} />
      <Item label="Copy" shortcut="Ctrl+C" disabled={!hasSel} onClick={run(C.copySelection)} />
      <Item label="Paste" shortcut="Ctrl+V" onClick={run(C.pasteClipboard)} />
      <Item label="Duplicate" shortcut="Ctrl+D" disabled={!hasSel} onClick={run(C.duplicateSelection)} />
      <Item label="Delete" shortcut="Del" disabled={!hasSel} onClick={run(C.deleteSelection)} />
      <div className="my-1 border-t border-chrome-border" />
      <Item label="Bring to Front" disabled={!hasSel} onClick={run(() => C.order("front"))} />
      <Item label="Bring Forward" disabled={!hasSel} onClick={run(() => C.order("forward"))} />
      <Item label="Send Backward" disabled={!hasSel} onClick={run(() => C.order("backward"))} />
      <Item label="Send to Back" disabled={!hasSel} onClick={run(() => C.order("back"))} />
      <div className="my-1 border-t border-chrome-border" />
      <Item label="Group" disabled={!hasSel} onClick={run(C.groupSelection)} />
      <Item label="Ungroup" disabled={!hasSel} onClick={run(C.ungroupSelection)} />
      <div className="my-1 border-t border-chrome-border" />
      <Item label="Select All" shortcut="Ctrl+A" onClick={run(C.selectAll)} />
      <Item label="Undo" shortcut="Ctrl+Z" onClick={run(undo)} />
      <Item label="Redo" shortcut="Ctrl+Y" onClick={run(redo)} />
    </div>
  );
}
