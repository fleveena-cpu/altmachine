import { useState } from "react";
import type { MachineProfile, ProfileValidationError } from "@altmachine/core";
import styles from "./ProfilesPanel.module.css";

interface MachineProfileFormProps {
  profile: MachineProfile;
  onSave: (profile: MachineProfile) => Promise<void>;
  onCancel: () => void;
  validate: (profile: MachineProfile) => Promise<ProfileValidationError[]>;
}

export function MachineProfileForm({
  profile: initialProfile,
  onSave,
  onCancel,
  validate,
}: MachineProfileFormProps) {
  const [profile, setProfile] = useState(initialProfile);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const handleInputChange = (field: keyof MachineProfile, value: unknown) => {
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

  const handleWorkAreaChange = (field: "width" | "height", value: number) => {
    setProfile((p) => ({
      ...p,
      workArea: {
        ...p.workArea,
        [field]: value,
      },
    }));
    setErrors((e) => {
      const newErrors = { ...e };
      delete newErrors.workArea;
      return newErrors;
    });
  };

  const handleConnectionChange = (field: string, value: unknown) => {
    setProfile((p) => ({
      ...p,
      connection: {
        ...p.connection,
        [field]: value,
      },
    }));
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
        <label htmlFor="name">Profile Name *</label>
        <input
          id="name"
          type="text"
          value={profile.name}
          onChange={(e) => handleInputChange("name", e.target.value)}
          aria-invalid={!!errors.name}
        />
        {errors.name && <span className={styles.error}>{errors.name}</span>}
      </div>

      <div className={styles.formGroup}>
        <label htmlFor="type">Machine Type</label>
        <select
          id="type"
          value={profile.type}
          onChange={(e) => handleInputChange("type", e.target.value)}
          disabled
        >
          <option value="plotter">Plotter</option>
          <option value="laser">Laser</option>
          <option value="cnc">CNC</option>
        </select>
      </div>

      <div className={styles.formRow}>
        <div className={styles.formGroup}>
          <label htmlFor="workWidth">Work Area Width (mm) *</label>
          <input
            id="workWidth"
            type="number"
            value={profile.workArea.width}
            onChange={(e) => handleWorkAreaChange("width", parseFloat(e.target.value))}
            aria-invalid={!!errors.workArea}
          />
          {errors.workArea && <span className={styles.error}>{errors.workArea}</span>}
        </div>

        <div className={styles.formGroup}>
          <label htmlFor="workHeight">Work Area Height (mm) *</label>
          <input
            id="workHeight"
            type="number"
            value={profile.workArea.height}
            onChange={(e) => handleWorkAreaChange("height", parseFloat(e.target.value))}
            aria-invalid={!!errors.workArea}
          />
        </div>
      </div>

      <div className={styles.formGroup}>
        <label htmlFor="maxFeed">Max Feed (mm/min) *</label>
        <input
          id="maxFeed"
          type="number"
          value={profile.maxFeed}
          onChange={(e) => handleInputChange("maxFeed", parseFloat(e.target.value))}
          aria-invalid={!!errors.maxFeed}
        />
        {errors.maxFeed && <span className={styles.error}>{errors.maxFeed}</span>}
      </div>

      <div className={styles.section}>
        <h3>Connection</h3>

        <div className={styles.formGroup}>
          <label htmlFor="connType">Type</label>
          <select
            id="connType"
            value={profile.connection.type}
            onChange={(e) => handleConnectionChange("conn_type", e.target.value)}
          >
            <option value="serial">Serial (USB)</option>
            <option value="tcp">Network (TCP)</option>
          </select>
        </div>

        {profile.connection.type === "serial" && (
          <>
            <div className={styles.formGroup}>
              <label htmlFor="port">Port</label>
              <input
                id="port"
                type="text"
                value={profile.connection.port || ""}
                onChange={(e) => handleConnectionChange("port", e.target.value)}
                placeholder="COM1 or /dev/ttyUSB0"
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="baud">Baud Rate</label>
              <select
                id="baud"
                value={profile.connection.baudRate || 115200}
                onChange={(e) => handleConnectionChange("baud_rate", parseInt(e.target.value))}
              >
                <option value={9600}>9600</option>
                <option value={19200}>19200</option>
                <option value={38400}>38400</option>
                <option value={115200}>115200</option>
              </select>
            </div>
          </>
        )}

        {profile.connection.type === "tcp" && (
          <div className={styles.formGroup}>
            <label htmlFor="tcpPort">IP:Port</label>
            <input
              id="tcpPort"
              type="text"
              value={profile.connection.port || ""}
              onChange={(e) => handleConnectionChange("port", e.target.value)}
              placeholder="192.168.1.100:23"
            />
          </div>
        )}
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
