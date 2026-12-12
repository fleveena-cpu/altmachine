import { useState } from "react";
import type { PlotterProcessProfile, ProfileValidationError } from "@altmachine/core";
import styles from "./ProfilesPanel.module.css";

interface PlotterProfileFormProps {
  profile: PlotterProcessProfile;
  onSave: (profile: PlotterProcessProfile) => Promise<void>;
  onCancel: () => void;
  validate: (profile: PlotterProcessProfile) => Promise<ProfileValidationError[]>;
}

export function PlotterProfileForm({
  profile: initialProfile,
  onSave,
  onCancel,
  validate,
}: PlotterProfileFormProps) {
  const [profile, setProfile] = useState(initialProfile);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const handleInputChange = (field: keyof PlotterProcessProfile, value: unknown) => {
    setProfile((p) => ({
      ...p,
      [field]: value,
    }));
    // Clear error for this field
    setErrors((e) => {
      const newErrors = { ...e };
      delete newErrors[field];
      return newErrors;
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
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
      console.error("Failed to save:", e);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={(e) => e.preventDefault()}>
      <div className={styles.formGroup}>
        <label htmlFor="pname">Profile Name *</label>
        <input
          id="pname"
          type="text"
          value={profile.name}
          onChange={(e) => handleInputChange("name", e.target.value)}
          aria-invalid={!!errors.name}
        />
        {errors.name && <span className={styles.error}>{errors.name}</span>}
      </div>

      <div className={styles.section}>
        <h3>Pen Control</h3>

        <div className={styles.formGroup}>
          <label htmlFor="penControl">Control Type</label>
          <select
            id="penControl"
            value={profile.penControl}
            onChange={(e) => handleInputChange("penControl", e.target.value)}
          >
            <option value="z-axis">Z-Axis (height)</option>
            <option value="servo">Servo (rotation)</option>
          </select>
        </div>

        <div className={styles.formRow}>
          <div className={styles.formGroup}>
            <label htmlFor="penUp">Pen Up Value</label>
            <input
              id="penUp"
              type="number"
              step={0.1}
              value={profile.penUp}
              onChange={(e) => handleInputChange("penUp", parseFloat(e.target.value))}
            />
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="penDown">Pen Down Value</label>
            <input
              id="penDown"
              type="number"
              step={0.1}
              value={profile.penDown}
              onChange={(e) => handleInputChange("penDown", parseFloat(e.target.value))}
            />
          </div>
        </div>

        <div className={styles.formGroup}>
          <label htmlFor="dwell">Dwell (milliseconds)</label>
          <input
            id="dwell"
            type="number"
            value={profile.dwellMs}
            onChange={(e) => handleInputChange("dwellMs", parseInt(e.target.value))}
            aria-invalid={!!errors.dwellMs}
          />
          {errors.dwellMs && <span className={styles.error}>{errors.dwellMs}</span>}
        </div>
      </div>

      <div className={styles.section}>
        <h3>Feed Rates</h3>

        <div className={styles.formRow}>
          <div className={styles.formGroup}>
            <label htmlFor="drawFeed">Draw Feed (mm/min) *</label>
            <input
              id="drawFeed"
              type="number"
              value={profile.drawFeed}
              onChange={(e) => handleInputChange("drawFeed", parseFloat(e.target.value))}
              aria-invalid={!!errors.drawFeed}
            />
            {errors.drawFeed && <span className={styles.error}>{errors.drawFeed}</span>}
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="travelFeed">Travel Feed (mm/min) *</label>
            <input
              id="travelFeed"
              type="number"
              value={profile.travelFeed}
              onChange={(e) => handleInputChange("travelFeed", parseFloat(e.target.value))}
              aria-invalid={!!errors.travelFeed}
            />
            {errors.travelFeed && <span className={styles.error}>{errors.travelFeed}</span>}
          </div>
        </div>
      </div>

      <div className={styles.formActions}>
        <button
          type="button"
          className={styles.primaryButton}
          onClick={handleSave}
          disabled={isSaving}
        >
          {isSaving ? "Saving..." : "Save Profile"}
        </button>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={onCancel}
          disabled={isSaving}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
