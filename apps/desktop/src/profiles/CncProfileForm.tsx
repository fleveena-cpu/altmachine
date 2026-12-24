import { useState } from "react";
import { Button, NumberField, TextField } from "@altmachine/ui";
import type { CncProcessProfile, ProfileValidationError } from "@altmachine/core";
import styles from "./ProfilesPanel.module.css";

interface CncProfileFormProps {
  profile: CncProcessProfile;
  onSave: (profile: CncProcessProfile) => Promise<void>;
  onCancel: () => void;
  validate: (profile: CncProcessProfile) => Promise<ProfileValidationError[]>;
}

export function CncProfileForm({
  profile: initialProfile,
  onSave,
  onCancel,
  validate,
}: CncProfileFormProps) {
  const [profile, setProfile] = useState(initialProfile);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleInputChange = (field: keyof CncProcessProfile, value: unknown) => {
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
        <h3>Spindle and Depth</h3>

        <NumberField
          label="Spindle Speed"
          unit="RPM"
          isRequired
          step={100}
          value={profile.spindleSpeed}
          onChange={(value) => handleInputChange("spindleSpeed", value)}
          errorMessage={errors.spindleSpeed}
        />

        <div className={styles.formRow}>
          <NumberField
            label="Retract Height"
            unit="mm"
            isRequired
            step={0.5}
            value={profile.retractHeight}
            onChange={(value) => handleInputChange("retractHeight", value)}
            errorMessage={errors.retractHeight}
          />
          <NumberField
            label="Cut Depth"
            unit="mm"
            isRequired
            step={0.5}
            value={profile.cutDepth}
            onChange={(value) => handleInputChange("cutDepth", value)}
            errorMessage={errors.cutDepth}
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
            label="Plunge Feed"
            unit="mm/min"
            isRequired
            value={profile.plungeFeed}
            onChange={(value) => handleInputChange("plungeFeed", value)}
            errorMessage={errors.plungeFeed}
          />
          <NumberField
            label="Cut Feed"
            unit="mm/min"
            isRequired
            value={profile.cutFeed}
            onChange={(value) => handleInputChange("cutFeed", value)}
            errorMessage={errors.cutFeed}
          />
        </div>

        <NumberField
          label="Travel Feed"
          unit="mm/min"
          isRequired
          value={profile.travelFeed}
          onChange={(value) => handleInputChange("travelFeed", value)}
          errorMessage={errors.travelFeed}
        />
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
