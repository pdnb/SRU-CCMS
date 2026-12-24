import { ActionMenu, type MenuAction } from "@/components/common/ActionMenu";
import { ActionPanel } from "@/components/common/ActionPanel";

export interface RecordAction extends MenuAction {
  /** Whether the viewer may do this now; the server checks again. */
  offered: boolean;
  /** A step of the record's normal course, so it may become the main button. */
  step?: boolean;
  /** Nothing to fill in: the form's own button is the main button. */
  direct?: boolean;
}

/**
 * Actions of a record, for its page header: the first step on offer as a button
 * and everything else in a menu. List the steps in the order of the work.
 */
export function RecordActions({ actions }: { actions: RecordAction[] }) {
  const offered = actions.filter((action) => action.offered);
  const next = offered.find((action) => action.step);

  return (
    <>
      <ActionMenu
        actions={offered
          .filter((action) => action !== next)
          .map(({ key, label, danger, kind, content }) => ({ key, label, danger, kind, content }))}
      />
      {next?.direct ? next.content : null}
      {next && !next.direct ? (
        <ActionPanel key={next.key} label={next.label} kind={next.kind} type="primary">
          {next.content}
        </ActionPanel>
      ) : null}
    </>
  );
}
