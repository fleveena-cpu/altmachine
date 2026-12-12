import { Button, EmptyState } from "@altmachine/ui";

/**
 * Walking-skeleton placeholder for S-01 (empty state only).
 * T-06 adds open/loading/view/error states and the View/Edit and dimension toggles.
 */
export function Workspace() {
  return (
    <EmptyState
      title="Open a drawing to start"
      body="Load an SVG or DXF file. You'll view it, edit it, generate G-code and send it to your plotter from this screen."
      action={
        <Button variant="primary" isDisabled aria-describedby="open-hint">
          Open SVG or DXF…
        </Button>
      }
    />
  );
}
