import { CANON_ISSUES } from "@lorsain/content/issues";
import {
  formatSignedDisplay,
  labelForInternal,
  toDisplayScale,
} from "@lorsain/content/stance-registry";

type Props = {
  positions: Record<string, number | null | undefined>;
  /** When true, omit issues with no set position. */
  hideUnset?: boolean;
  title?: string;
};

/** Read-only institutional platform table. */
export function PlatformTable({ positions, hideUnset = false, title }: Props) {
  const rows = CANON_ISSUES.filter((issue) => {
    const v = positions[issue.id];
    if (hideUnset && (v == null || !Number.isFinite(v))) return false;
    return true;
  });

  if (!rows.length) {
    return (
      <p className="lo-muted" style={{ margin: 0 }}>
        No detailed positions published yet.
      </p>
    );
  }

  return (
    <div className="lo-platform-table-wrap">
      {title ? <h3 className="lo-platform-table-title">{title}</h3> : null}
      <table className="lo-platform-table">
        <thead>
          <tr>
            <th scope="col">Issue</th>
            <th scope="col">Position</th>
            <th scope="col">Score</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((issue) => {
            const internal = positions[issue.id];
            const unset = internal == null || !Number.isFinite(internal);
            return (
              <tr key={issue.id}>
                <th scope="row">
                  <span className="lo-platform-issue">{issue.name}</span>
                  <span className="lo-platform-endpoints lo-muted">
                    {issue.low} ↔ {issue.high}
                  </span>
                </th>
                <td>{unset ? "Not set" : labelForInternal(issue.id, Number(internal))}</td>
                <td className="lo-tabular">
                  {unset ? "—" : formatSignedDisplay(toDisplayScale(Number(internal)))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
