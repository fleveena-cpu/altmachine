import { useState } from "react";
import { Button, NumberField, TextField } from "@altmachine/ui";
import type { LaserProcessProfile, ProfileValidationError } from "@altmachine/core";
import styles from "./ProfilesPanel.module.css";

interface LaserProfileFormProps {
  profile: LaserProcessProfile;
  onSave: (profile: LaserProcessProfile) => Promise<void>;
  onCancel: () => void;
  validate: (profile: LaserProcessProfile) => Promise<ProfileValidationError[]>;
}

export function LaserProfileForm({
  profile: initialProfile,
  onSave,
  onCancel,
  validate,
}: LaserProfileFormProps) {
  const [profile, setProfile] = useState(initialProfile);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleInputChange = (field: keyof LaserProcessProfile, value: unknown) => {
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
        <h3>Laser Control</h3>

        <NumberField
          label="Cut Power"
          unit="%"
          isRequired
          step={1}
          value={profile.cutPower}
          onChange={(value) => handleInputChange("cutPower", value)}
          errorMessage={errors.cutPower}
        />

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
            label="Cut Feed"
            unit="mm/min"
            isRequired
            value={profile.cutFeed}
            onChange={(value) => handleInputChange("cutFeed", value)}
            errorMessage={errors.cutFeed}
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
