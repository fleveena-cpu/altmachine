import { useState } from "react";
import { Button, NumberField, Select, TextField } from "@altmachine/ui";
import type { PlotterProcessProfile, ProfileValidationError } from "@altmachine/core";
import styles from "./ProfilesPanel.module.css";

interface PlotterProfileFormProps {
  profile: PlotterProcessProfile;
  onSave: (profile: PlotterProcessProfile) => Promise<void>;
  onCancel: () => void;
  validate: (profile: PlotterProcessProfile) => Promise<ProfileValidationError[]>;
}

const PEN_CONTROL_OPTIONS = [
  { id: "z-axis", label: "Z-Axis (height)" },
  { id: "servo", label: "Servo (rotation)" },
];

export function PlotterProfileForm({
  profile: initialProfile,
  onSave,
  onCancel,
  validate,
}: PlotterProfileFormProps) {
  const [profile, setProfile] = useState(initialProfile);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleInputChange = (field: keyof PlotterProcessProfile, value: unknown) => {
    setProfile((p) => ({ ...p, [field]: value }));
    setErrors((e) => {
      const next = { ...e };
      delete next[field];
      return next;
    });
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

      <div className={styles.section}>
        <h3>Pen Control</h3>

        <Select
          label="Control Type"
          options={PEN_CONTROL_OPTIONS}
          selectedKey={profile.penControl}
          onSelectionChange={(key) => handleInputChange("penControl", String(key))}
        />

        <div className={styles.formRow}>
          <NumberField
            label="Pen Up Value"
            step={0.1}
            value={profile.penUp}
            onChange={(value) => handleInputChange("penUp", value)}
          />
          <NumberField
            label="Pen Down Value"
            step={0.1}
            value={profile.penDown}
            onChange={(value) => handleInputChange("penDown", value)}
          />
        </div>

        <NumberField
          label="Dwell (ms)"
          value={profile.dwellMs}
          onChange={(value) => handleInputChange("dwellMs", value)}
          errorMessage={errors.dwellMs}
        />
      </div>

      <div className={styles.section}>
        <h3>Feed Rates</h3>

        <div className={styles.formRow}>
          <NumberField
            label="Draw Feed"
            unit="mm/min"
            isRequired
            value={profile.drawFeed}
            onChange={(value) => handleInputChange("drawFeed", value)}
            errorMessage={errors.drawFeed}
          />
          <NumberField
            label="Travel Feed"
            unit="mm/min"
            isRequired
            value={profile.travelFeed}
            onChange={(value) => handleInputChange("travelFeed", value)}
            errorMessage={errors.travelFeed}
          />
        </div>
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
