import { useState } from "react";
import { FolderOpen } from "lucide-react";
import {
  AmDialog,
  Button,
  EmptyState,
  IconButton,
  NumberField,
  Panel,
  ProgressBar,
  Select,
  Slider,
  StatusBadge,
  Tabs,
  TextField,
  Toast,
  ToastRegion,
  ToggleGroup,
  type TabItem,
} from "@altmachine/ui";

/**
 * Dev-only component gallery (docs/ux/DESIGN_SYSTEM.md). Not bundled in production: only
 * reachable at `/gallery` when the Vite dev server runs in dev mode (see main.tsx).
 * Shows every base component in every state it supports, for review and axe checks.
 */
export default function Gallery() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [toastVisible, setToastVisible] = useState(true);
  const [view, setView] = useState<string[]>(["view"]);

  const tabItems: TabItem[] = [
    { id: "profiles", label: "Profiles", content: <p>S-02 Profiles panel content.</p> },
    { id: "gcode", label: "G-code", content: <p>S-03 G-code panel content.</p> },
    { id: "send", label: "Send", content: <p>S-04 Send panel content.</p> },
  ];

  return (
    <main style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "32px" }}>
      <h1>AltMachine component gallery</h1>

      <section aria-labelledby="g-button">
        <h2 id="g-button">Button</h2>
        <div style={{ display: "flex", gap: "8px" }}>
          <Button variant="primary">Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="primary" isDisabled>
            Primary disabled
          </Button>
        </div>
      </section>

      <section aria-labelledby="g-iconbutton">
        <h2 id="g-iconbutton">IconButton</h2>
        <div style={{ display: "flex", gap: "8px" }}>
          <IconButton icon={FolderOpen} label="Open file" />
          <IconButton icon={FolderOpen} label="Open file (primary)" variant="primary" />
          <IconButton icon={FolderOpen} label="Open file (disabled)" isDisabled />
        </div>
      </section>

      <section aria-labelledby="g-togglegroup">
        <h2 id="g-togglegroup">ToggleGroup</h2>
        <ToggleGroup
          aria-label="View or Edit mode"
          options={[
            { id: "view", label: "View" },
            { id: "edit", label: "Edit" },
          ]}
          selectedKeys={view}
          onSelectionChange={(keys) => setView(Array.from(keys as Set<string>))}
        />
      </section>

      <section aria-labelledby="g-tabs">
        <h2 id="g-tabs">Tabs</h2>
        <Tabs aria-label="Side panel" items={tabItems} />
      </section>

      <section aria-labelledby="g-select">
        <h2 id="g-select">Select</h2>
        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
          <Select
            label="Machine profile"
            options={[
              { id: "plotter-a", label: "Plotter A" },
              { id: "plotter-b", label: "Plotter B" },
            ]}
          />
          <Select
            label="Port (error state)"
            options={[{ id: "com3", label: "COM3" }]}
            errorMessage="No ports found"
          />
          <Select label="Port (disabled)" options={[{ id: "com3", label: "COM3" }]} isDisabled />
        </div>
      </section>

      <section aria-labelledby="g-textfield">
        <h2 id="g-textfield">TextField</h2>
        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
          <TextField label="Profile name" placeholder="My plotter" />
          <TextField label="Profile name (error)" errorMessage="Name is required" />
          <TextField label="Profile name (disabled)" isDisabled defaultValue="Locked" />
        </div>
      </section>

      <section aria-labelledby="g-numberfield">
        <h2 id="g-numberfield">NumberField</h2>
        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
          <NumberField label="Travel height" unit="mm" defaultValue={5} />
          <NumberField label="Feed rate" unit="mm/min" defaultValue={1200} />
          <NumberField label="Travel height (error)" unit="mm" errorMessage="Must be positive" />
        </div>
      </section>

      <section aria-labelledby="g-progress">
        <h2 id="g-progress">ProgressBar</h2>
        <div style={{ display: "flex", gap: "24px", flexWrap: "wrap" }}>
          <ProgressBar label="Importing (determinate)" value={62} />
          <ProgressBar label="Generating (indeterminate)" isIndeterminate />
        </div>
      </section>

      <section aria-labelledby="g-slider">
        <h2 id="g-slider">Slider</h2>
        <div style={{ display: "flex", gap: "24px", flexWrap: "wrap" }}>
          <Slider
            label="Playback position"
            minValue={0}
            maxValue={1}
            step={0.01}
            defaultValue={0.4}
          />
        </div>
      </section>

      <section aria-labelledby="g-statusbadge">
        <h2 id="g-statusbadge">StatusBadge</h2>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <StatusBadge tone="ok" label="All checks passed" />
          <StatusBadge tone="warning" label="Warning: slow feed" />
          <StatusBadge tone="danger" label="Blocking error" />
          <StatusBadge tone="neutral" label="Idle" />
        </div>
      </section>

      <section aria-labelledby="g-panel">
        <h2 id="g-panel">Panel</h2>
        <Panel title="Example panel">
          <p>Panel content goes here.</p>
        </Panel>
      </section>

      <section aria-labelledby="g-emptystate">
        <h2 id="g-emptystate">EmptyState</h2>
        <EmptyState
          title="Open a drawing to start"
          body="SVG and DXF files are supported."
          action={<Button variant="primary">Open</Button>}
        />
      </section>

      <section aria-labelledby="g-dialog">
        <h2 id="g-dialog">Dialog</h2>
        <Button onPress={() => setDialogOpen(true)}>Open confirmation dialog</Button>
        <AmDialog
          title="Discard unsaved edits?"
          isOpen={dialogOpen}
          onOpenChange={setDialogOpen}
          footer={
            <>
              <Button onPress={() => setDialogOpen(false)}>Cancel</Button>
              <Button variant="primary" onPress={() => setDialogOpen(false)}>
                Discard
              </Button>
            </>
          }
        >
          <p>Your edits since the last save will be lost.</p>
        </AmDialog>
      </section>

      <section aria-labelledby="g-toast">
        <h2 id="g-toast">Toast</h2>
        <Button onPress={() => setToastVisible(true)}>Show toast</Button>
        {toastVisible ? (
          <ToastRegion>
            <Toast tone="ok" message="G-code saved" onDismiss={() => setToastVisible(false)} />
          </ToastRegion>
        ) : null}
      </section>
    </main>
  );
}
