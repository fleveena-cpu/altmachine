import { useState } from "react";
import { Button, NumberField, Select, TextField } from "@altmachine/ui";
import type { MachineProfile, ProfileValidationError } from "@altmachine/core";
import styles from "./ProfilesPanel.module.css";

interface MachineProfileFormProps {
  profile: MachineProfile;
  /** True for a brand-new profile that has never been saved; type is only choosable then, since
   * changing an existing machine's type would orphan its process profiles (R-11). */
  isNew: boolean;
  onSave: (profile: MachineProfile) => Promise<void>;
  onCancel: () => void;
  validate: (profile: MachineProfile) => Promise<ProfileValidationError[]>;
}

// CNC isn't selectable yet (R-11's other half, a separate task); listing it here with no process
// profile form behind it would let a user create a machine with no way to generate G-code for it.
const MACHINE_TYPE_OPTIONS = [
  { id: "plotter", label: "Plotter" },
  { id: "laser", label: "Laser" },
];

const CONNECTION_TYPE_OPTIONS = [
  { id: "serial", label: "Serial (USB)" },
  { id: "tcp", label: "Network (TCP)" },
];

const BAUD_RATE_OPTIONS = [
  { id: "9600", label: "9600" },
  { id: "19200", label: "19200" },
  { id: "38400", label: "38400" },
  { id: "115200", label: "115200" },
];

export function MachineProfileForm({
  profile: initialProfile,
  isNew,
  onSave,
  onCancel,
  validate,
}: MachineProfileFormProps) {
  const [profile, setProfile] = useState(initialProfile);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const clearError = (field: string) => {
    setErrors((e) => {
      const next = { ...e };
      delete next[field];
      return next;
    });
  };

  const handleInputChange = (field: keyof MachineProfile, value: unknown) => {
    setProfile((p) => ({ ...p, [field]: value }));
    clearError(field);
  };

  const handleWorkAreaChange = (field: "width" | "height", value: number) => {
    setProfile((p) => ({ ...p, workArea: { ...p.workArea, [field]: value } }));
    clearError("workArea");
  };

  const handleConnectionChange = (field: string, value: unknown) => {
    setProfile((p) => ({ ...p, connection: { ...p.connection, [field]: value } }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const validationErrors = await validate(profile);
      if (validationErrors.length > 0) {
        const errorMap: Record<string, string> = {};
        validationErrors.forEach((err) => {
          errorMap[err.field] = err.message;
        });
        setErrors(errorMap);
        return;
      }
      await onSave(profile);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={(e) => e.preventDefault()}>
      <TextField
        label="Profile Name"
        isRequired
        value={profile.name}
        onChange={(value) => handleInputChange("name", value)}
        errorMessage={errors.name}
      />

      <Select
        label="Machine Type"
        options={MACHINE_TYPE_OPTIONS}
        selectedKey={profile.type}
        isDisabled={!isNew}
        description={
          isNew
            ? undefined
            : "Type can only be set when creating a new machine; changing it would orphan its process profiles."
        }
        onSelectionChange={(key) => handleInputChange("type", String(key))}
      />

      <div className={styles.formRow}>
        <NumberField
          label="Work Area Width"
          unit="mm"
          isRequired
          value={profile.workArea.width}
          onChange={(value) => handleWorkAreaChange("width", value)}
          errorMessage={errors.workArea}
        />
        <NumberField
          label="Work Area Height"
          unit="mm"
          isRequired
          value={profile.workArea.height}
          onChange={(value) => handleWorkAreaChange("height", value)}
          errorMessage={errors.workArea}
        />
      </div>

      <NumberField
        label="Max Feed"
        unit="mm/min"
        isRequired
        value={profile.maxFeed}
        onChange={(value) => handleInputChange("maxFeed", value)}
        errorMessage={errors.maxFeed}
      />

      <div className={styles.section}>
        <h3>Connection</h3>

        <Select
          label="Type"
          options={CONNECTION_TYPE_OPTIONS}
          selectedKey={profile.connection.type}
          onSelectionChange={(key) => handleConnectionChange("type", String(key))}
        />

        {profile.connection.type === "serial" && (
          <>
            <TextField
              label="Port"
              value={profile.connection.port || ""}
              onChange={(value) => handleConnectionChange("port", value)}
              placeholder="COM1 or /dev/ttyUSB0"
            />
            <Select
              label="Baud Rate"
              options={BAUD_RATE_OPTIONS}
              selectedKey={String(profile.connection.baudRate ?? 115200)}
              onSelectionChange={(key) =>
                handleConnectionChange("baudRate", parseInt(String(key), 10))
              }
            />
          </>
        )}

        {profile.connection.type === "tcp" && (
          <TextField
            label="IP:Port"
            value={profile.connection.port || ""}
            onChange={(value) => handleConnectionChange("port", value)}
            placeholder="192.168.1.100:23"
          />
        )}
      </div>

      {saveError && (
        <p role="alert" className={styles.error}>
          Could not save profile: {saveError}
        </p>
      )}

      <div className={styles.formActions}>
        <Button variant="primary" onPress={handleSave} isDisabled={isSaving}>
          {isSaving ? "Saving…" : "Save Profile"}
        </Button>
        <Button onPress={onCancel} isDisabled={isSaving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
