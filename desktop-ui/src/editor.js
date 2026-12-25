import { EditorView, basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { isolateHistory, undo, redo, undoDepth, redoDepth } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';

export function createEditor(parent, onUpdate, onCompositionEnd) {
  const extensions = [
    basicSetup, markdown(), EditorView.contentAttributes.of({ 'aria-label': 'Markdown 源码', spellcheck: 'false' }),
    EditorView.updateListener.of(onUpdate),
    EditorView.domEventHandlers({ compositionend: onCompositionEnd }),
  ];
  const state = (doc) => EditorState.create({ doc, extensions });
  const empty = state('');
  const view = new EditorView({ parent, state: empty });
  return {
    view, state, empty,
    status: () => ({
      undo: undoDepth(view.state) === 0,
      redo: redoDepth(view.state) === 0,
      clear: view.state.selection.main.empty,
    }),
    undo: () => undo(view),
    redo: () => redo(view),
    format(change) {
      view.dispatch({ ...change, scrollIntoView: true, annotations: isolateHistory.of('full'), userEvent: 'input.format' });
    },
    jump(line, select) {
      const at = view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines))).from;
      view.dispatch({
        selection: select ? { anchor: at } : undefined,
        effects: EditorView.scrollIntoView(at, { y: 'start', yMargin: 19 }),
      });
    },
  };
}
