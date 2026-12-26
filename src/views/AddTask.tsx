import { Plus } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { MAX_TASK_TITLE } from '../lists/model';

interface AddTaskProps {
  label: string;
  onAdd: (title: string) => void;
  /** Several lines at once are a list, so they go to the paste dialog. */
  onPasteLines: (text: string) => void;
  /** For a row opened by a button. It closes when it is left empty. */
  onClose?: (reason: 'left' | 'escape' | 'backspace') => void;
  inputRef?: RefObject<HTMLInputElement>;
}

export function AddTask({ label, onAdd, onPasteLines, onClose, inputRef }: AddTaskProps) {
  const [draft, setDraft] = useState('');
  const ownRef = useRef<HTMLInputElement>(null);
  const fieldRef = inputRef ?? ownRef;
  const opened = Boolean(onClose);
  // Closing with Escape or Backspace also blurs the field, which must not add or close again.
  const closed = useRef(false);

  useEffect(() => {
    if (opened) fieldRef.current?.focus();
  }, [opened, fieldRef]);

  function add() {
    const title = draft.trim();
    if (!title) return;
    onAdd(title);
    setDraft('');
  }

  function close(reason: 'escape' | 'backspace') {
    closed.current = true;
    onClose?.(reason);
  }

  return (
    <form
      className="add-task"
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
      onBlur={(event) => {
        // Switching to another window also blurs the field, but it is still the active one.
        if (!onClose || closed.current || document.activeElement === fieldRef.current) return;
        if (event.currentTarget.contains(event.relatedTarget)) return;
        add();
        onClose('left');
      }}
    >
      <Plus aria-hidden="true" />
      <input
        ref={fieldRef}
        value={draft}
        placeholder={label}
        aria-label={label}
        maxLength={MAX_TASK_TITLE}
        enterKeyHint="done"
        autoComplete="off"
        onChange={(event) => setDraft(event.target.value)}
        onPaste={(event) => {
          const text = event.clipboardData.getData('text');
          if (!/\S[^\S\n]*\n\s*\S/.test(text)) return;
          event.preventDefault();
          onPasteLines(text);
        }}
        onKeyDown={(event) => {
          if (!onClose) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            close('escape');
          } else if (event.key === 'Backspace' && !draft) {
            event.preventDefault();
            close('backspace');
          }
        }}
      />
      {draft.trim() && (
        // Keeps the keyboard open and the field focused for the next one.
        <button type="submit" onMouseDown={(event) => event.preventDefault()}>Add</button>
      )}
    </form>
  );
}
